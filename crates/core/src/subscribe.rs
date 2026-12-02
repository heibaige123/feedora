use feedora_db::repo::{self, NewFeed};
use feedora_feed::{
    DiscoveredFeed, Fetched, ParsedFeed, extract_feed_links, no_candidates, parse_feed,
    probe_candidates,
};
use feedora_shared::{AppError, AppResult, new_id, normalize_http_url, now_utc_iso};

use crate::Core;
use crate::types::{AddResult, Candidate, DiscoverResult};

const MAX_PROBES: usize = 3;

/// Longest address we accept before the SSRF guard and `url` crate see it.
pub const MAX_SUBSCRIBE_INPUT_LEN: usize = 2048;

/// Shared by the Tauri command and the agent API so both reject the same paste junk.
pub fn validate_input(input: &str) -> AppResult<&str> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err(AppError::invalid_input("Enter a feed URL"));
    }
    if trimmed.chars().count() > MAX_SUBSCRIBE_INPUT_LEN {
        return Err(AppError::invalid_input(
            "Address is too long — check for pasted junk",
        ));
    }
    Ok(trimmed)
}

impl Core {
    pub async fn discover(&self, input: &str) -> AppResult<DiscoverResult> {
        let normalized = normalize_input(input)?;
        let response = self.fetch_once(&normalized).await?;

        if let Ok(parsed) = parse_feed(
            &response.body,
            response.content_type.as_deref(),
            Some(&response.final_url),
        ) {
            return Ok(DiscoverResult {
                normalized_url: response.final_url.clone(),
                candidates: vec![Candidate {
                    title: parsed.title,
                    url: response.final_url,
                    kind: parsed.kind.as_str().to_string(),
                }],
            });
        }

        let links = extract_feed_links(&response.text(), &response.final_url);
        if !links.is_empty() {
            return Ok(DiscoverResult {
                normalized_url: response.final_url,
                candidates: links.into_iter().map(to_candidate).collect(),
            });
        }

        for candidate in probe_candidates(&response.final_url)
            .into_iter()
            .take(MAX_PROBES)
        {
            let Ok(probed) = self.fetch_once(&candidate).await else {
                continue;
            };
            if let Ok(parsed) = parse_feed(
                &probed.body,
                probed.content_type.as_deref(),
                Some(&probed.final_url),
            ) {
                return Ok(DiscoverResult {
                    normalized_url: probed.final_url.clone(),
                    candidates: vec![Candidate {
                        title: parsed.title,
                        url: probed.final_url,
                        kind: parsed.kind.as_str().to_string(),
                    }],
                });
            }
        }

        Err(no_candidates(&response.final_url))
    }

    pub async fn add(&self, input: &str) -> AppResult<AddResult> {
        let normalized = normalize_input(input)?;

        if let Some(existing) = self
            .db
            .with_conn(|conn| repo::feeds::find_by_normalized(conn, &normalized))?
        {
            return self.already_added(existing);
        }

        let (parsed, response) = self.resolve_feed(&normalized).await?;
        let canonical =
            normalize_http_url(&response.final_url).unwrap_or_else(|| normalized.clone());

        if let Some(existing) = self
            .db
            .with_conn(|conn| repo::feeds::find_by_normalized(conn, &canonical))?
        {
            return self.already_added(existing);
        }

        let now = now_utc_iso();
        let feed_id = new_id();

        let new_feed = NewFeed {
            id: feed_id.clone(),
            url: normalized,
            url_normalized: canonical,
            site_url: parsed.site_url.clone(),
            title: parsed.title.clone(),
            description: parsed.description.clone(),
            icon_url: parsed.icon_url.clone(),
            feed_type: parsed.kind.as_str().to_string(),
            created_at: now,
        };
        self.db
            .with_conn(|conn| repo::feeds::insert(conn, &new_feed))?;

        let new_articles = match self.ingest(&feed_id, &parsed) {
            Ok(count) => count,
            Err(error) => return self.add_failed(&feed_id, error),
        };

        self.finish_add(&feed_id, &parsed, &response, new_articles)
    }

    fn already_added(&self, feed: repo::FeedRow) -> AppResult<AddResult> {
        Ok(AddResult {
            feed: self.summary(feed)?,
            already_existed: true,
            new_articles: 0,
            warning: None,
        })
    }

    fn add_failed(&self, feed_id: &str, error: AppError) -> AppResult<AddResult> {
        tracing::warn!(%feed_id, error = %error.message, "initial fetch failed");
        let feed = self
            .db
            .with_conn(|conn| repo::feeds::get(conn, feed_id))?
            .ok_or_else(|| AppError::internal("The feed could not be read back after writing"))?;
        Ok(AddResult {
            feed: self.summary(feed)?,
            already_existed: false,
            new_articles: 0,
            warning: Some(error.user_message),
        })
    }

    fn finish_add(
        &self,
        feed_id: &str,
        parsed: &ParsedFeed,
        response: &feedora_feed::FetchResponse,
        new_articles: i32,
    ) -> AppResult<AddResult> {
        let fetched_at = now_utc_iso();
        self.db.with_conn(|conn| {
            repo::feeds::record_success(
                conn,
                &feedora_db::repo::FeedFetchSuccess {
                    feed_id: feed_id.to_string(),
                    etag: response.etag.clone(),
                    last_modified: response.last_modified.clone(),
                    title: Some(parsed.title.clone()),
                    site_url: parsed.site_url.clone(),
                    description: parsed.description.clone(),
                    icon_url: parsed.icon_url.clone(),
                    feed_type: Some(parsed.kind.as_str().to_string()),
                    fetched_at,
                    next_fetch_at: crate::next_fetch_at(60),
                },
            )
        })?;

        let feed = self
            .db
            .with_conn(|conn| repo::feeds::get(conn, feed_id))?
            .ok_or_else(|| AppError::internal("The feed could not be read back after writing"))?;

        Ok(AddResult {
            feed: self.summary(feed)?,
            already_existed: false,
            new_articles,
            warning: None,
        })
    }

    async fn resolve_feed(
        &self,
        normalized: &str,
    ) -> AppResult<(ParsedFeed, feedora_feed::FetchResponse)> {
        let response = self.fetch_once(normalized).await?;
        if let Ok(parsed) = parse_feed(
            &response.body,
            response.content_type.as_deref(),
            Some(&response.final_url),
        ) {
            return Ok((parsed, response));
        }

        let discovered = self.discover(normalized).await?;

        for candidate in discovered.candidates.iter().take(MAX_PROBES) {
            let Ok(probed) = self.fetch_once(&candidate.url).await else {
                continue;
            };
            if let Ok(parsed) = parse_feed(
                &probed.body,
                probed.content_type.as_deref(),
                Some(&probed.final_url),
            ) {
                return Ok((parsed, probed));
            }
        }

        Err(AppError::parse(
            "No RSS / Atom / JSON Feed found at this address",
        ))
    }

    pub(crate) async fn fetch_once(&self, url: &str) -> AppResult<feedora_feed::FetchResponse> {
        match self.http.fetch(url, None).await? {
            Fetched::NotModified => match self.http.fetch(url, None).await? {
                Fetched::NotModified => Err(AppError::parse(
                    "The server returned an empty response (304)",
                )),
                Fetched::Ok(response) => Ok(response),
            },
            Fetched::Ok(response) => Ok(response),
        }
    }
}

fn normalize_input(input: &str) -> AppResult<String> {
    normalize_http_url(input)
        .ok_or_else(|| AppError::invalid_input("Enter a URL starting with http:// or https://"))
}

fn to_candidate(link: DiscoveredFeed) -> Candidate {
    Candidate {
        title: link.title,
        url: link.url,
        kind: link.kind.as_str().to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_input_without_scheme() {
        assert!(normalize_input("example.com/feed").is_err());
        assert!(normalize_input("ftp://example.com/feed").is_err());
        assert_eq!(
            normalize_input(" https://example.com/feed?utm_source=x ").expect("should pass"),
            "https://example.com/feed"
        );
    }

    #[test]
    fn input_validation_trims_and_caps_length() {
        assert_eq!(
            validate_input("  https://example.com/rss  ").expect("should pass"),
            "https://example.com/rss"
        );
        assert!(validate_input("   ").is_err());
        assert!(validate_input(&"a".repeat(MAX_SUBSCRIBE_INPUT_LEN + 1)).is_err());
    }
}
