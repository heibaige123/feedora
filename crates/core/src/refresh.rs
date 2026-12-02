use std::time::Instant;

use feedora_article::{sanitize_body, to_plain_text, word_count};
use feedora_db::repo::{self, FeedFetchFailure, FeedFetchSuccess, FeedRow, NewArticle, NewEntry};
use feedora_feed::{Conditional, Fetched, ParsedFeed};
use feedora_shared::{AppError, AppResult, canonical_url_hash, excerpt, new_id, now_utc_iso};

use crate::Core;
use crate::types::{RefreshResult, RefreshStatus};

const MAX_ENTRIES: usize = 200;

const SUMMARY_CHARS: usize = 240;

pub(crate) fn backoff_minutes(interval_minutes: i64, consecutive_failures: i64) -> i64 {
    let base = interval_minutes.max(5);
    let exponent = consecutive_failures.clamp(0, 6);
    (base.saturating_mul(1 << exponent)).min(6 * 60)
}

struct Prepared {
    article: NewArticle,
    entry: NewEntry,
    content_html: Option<String>,
    word_count: i32,
}

impl Core {
    pub async fn refresh(&self, feed_id: &str) -> AppResult<RefreshResult> {
        let feed = self
            .db
            .with_conn(|conn| repo::feeds::get(conn, feed_id))?
            .ok_or_else(|| AppError::not_found("This feed no longer exists"))?;

        if feed.is_paused {
            return Ok(RefreshResult {
                feed_id: feed_id.to_string(),
                status: RefreshStatus::Paused,
                new_articles: 0,
                total_entries: 0,
                duration_ms: 0,
                error_message: None,
            });
        }

        let started_at = now_utc_iso();
        let log_id = self
            .db
            .with_conn(|conn| repo::logs::start(conn, feed_id, &started_at))?;
        let began = Instant::now();

        let conditional = Conditional {
            etag: feed.etag.clone(),
            last_modified: feed.last_modified.clone(),
        };

        let outcome = self
            .http
            .fetch(&feed.url_normalized, Some(&conditional))
            .await;

        match outcome {
            Ok(Fetched::NotModified) => {
                let now = now_utc_iso();
                let next = crate::next_fetch_at(i64::from(feed.fetch_interval_minutes));
                self.db.with_conn(|conn| {
                    repo::feeds::record_not_modified(conn, feed_id, &now, &next)?;
                    repo::logs::finish(
                        conn,
                        log_id,
                        &now,
                        &repo::logs::Finished {
                            status: "not_modified",
                            http_status: Some(304),
                            duration_ms: elapsed_ms(began),
                            items_found: 0,
                            items_new: 0,
                            bytes: None,
                            error_code: None,
                            error_message: None,
                        },
                    )
                })?;
                Ok(RefreshResult {
                    feed_id: feed_id.to_string(),
                    status: RefreshStatus::NotModified,
                    new_articles: 0,
                    total_entries: 0,
                    duration_ms: elapsed_ms(began),
                    error_message: None,
                })
            }
            Ok(Fetched::Ok(response)) => {
                let parsed = match feedora_feed::parse_feed(
                    &response.body,
                    response.content_type.as_deref(),
                ) {
                    Ok(parsed) => parsed,
                    Err(error) => {
                        self.record_failure(&feed, &error, log_id, began)?;
                        return Ok(failure_result(feed_id, &error, began));
                    }
                };

                let total_entries = parsed.entries.len() as i32;
                let inserted = self.ingest(feed_id, &parsed)?;
                let now = now_utc_iso();

                self.db.with_conn(|conn| {
                    repo::feeds::record_success(
                        conn,
                        &FeedFetchSuccess {
                            feed_id: feed_id.to_string(),
                            etag: response.etag.clone(),
                            last_modified: response.last_modified.clone(),
                            title: Some(parsed.title.clone()),
                            site_url: parsed.site_url.clone(),
                            description: parsed.description.clone(),
                            icon_url: parsed.icon_url.clone(),
                            feed_type: Some(parsed.kind.as_str().to_string()),
                            fetched_at: now.clone(),
                            next_fetch_at: crate::next_fetch_at(i64::from(
                                feed.fetch_interval_minutes,
                            )),
                        },
                    )?;
                    repo::logs::finish(
                        conn,
                        log_id,
                        &now,
                        &repo::logs::Finished {
                            status: "ok",
                            http_status: Some(i32::from(response.status)),
                            duration_ms: elapsed_ms(began),
                            items_found: total_entries,
                            items_new: inserted,
                            bytes: Some(response.body.len() as i32),
                            error_code: None,
                            error_message: None,
                        },
                    )
                })?;

                Ok(RefreshResult {
                    feed_id: feed_id.to_string(),
                    status: RefreshStatus::Ok,
                    new_articles: inserted,
                    total_entries,
                    duration_ms: elapsed_ms(began),
                    error_message: None,
                })
            }
            Err(error) => {
                self.record_failure(&feed, &error, log_id, began)?;
                Ok(failure_result(feed_id, &error, began))
            }
        }
    }

    pub async fn refresh_all(&self) -> AppResult<Vec<RefreshResult>> {
        let feeds = self.db.with_conn(repo::feeds::list)?;
        let mut results = Vec::with_capacity(feeds.len());
        for feed in feeds {
            if feed.is_paused {
                continue;
            }
            match self.refresh(&feed.id).await {
                Ok(result) => results.push(result),
                Err(error) => {
                    tracing::warn!(feed_id = %feed.id, error = %error.message, "refresh failed");
                    results.push(RefreshResult {
                        feed_id: feed.id.clone(),
                        status: RefreshStatus::Error,
                        new_articles: 0,
                        total_entries: 0,
                        duration_ms: 0,
                        error_message: Some(error.user_message),
                    });
                }
            }
        }
        Ok(results)
    }

    pub fn ingest(&self, feed_id: &str, parsed: &ParsedFeed) -> AppResult<i32> {
        let fetched_at = now_utc_iso();
        let prepared = prepare_entries(feed_id, parsed, &fetched_at);

        self.db.with_conn(|conn| {
            let tx = conn.unchecked_transaction().map_err(|source| {
                AppError::database("Could not start a database transaction").with_source(source)
            })?;

            let mut inserted = 0i32;
            for item in &prepared {
                if repo::entries::exists(&tx, feed_id, &item.entry.entry_key)? {
                    continue;
                }
                let article_id = repo::articles::insert_or_get(&tx, &item.article)?;
                let keep_existing = repo::articles::has_extracted_content(&tx, &article_id)?;
                if let Some(html) = item.content_html.as_deref()
                    && !keep_existing
                {
                    repo::articles::save_content(
                        &tx,
                        &article_id,
                        html,
                        "feed",
                        item.word_count,
                        &fetched_at,
                    )?;
                }
                let entry = NewEntry {
                    id: item.entry.id.clone(),
                    feed_id: item.entry.feed_id.clone(),
                    article_id: article_id.clone(),
                    entry_key: item.entry.entry_key.clone(),
                    guid: item.entry.guid.clone(),
                    url: item.entry.url.clone(),
                    title: item.entry.title.clone(),
                    summary: item.entry.summary.clone(),
                    author: item.entry.author.clone(),
                    published_at: item.entry.published_at.clone(),
                    fetched_at: item.entry.fetched_at.clone(),
                    created_at: item.entry.created_at.clone(),
                };
                if repo::entries::insert(&tx, &entry)? {
                    inserted += 1;
                }
            }

            tx.commit().map_err(|source| {
                AppError::database("Could not commit the database transaction").with_source(source)
            })?;
            Ok(inserted)
        })
    }

    fn record_failure(
        &self,
        feed: &FeedRow,
        error: &AppError,
        log_id: i64,
        began: Instant,
    ) -> AppResult<()> {
        let now = now_utc_iso();
        let failures = feed.consecutive_failures + 1;
        let next = feedora_shared::iso_after_minutes(backoff_minutes(
            i64::from(feed.fetch_interval_minutes),
            i64::from(failures),
        ));

        self.db.with_conn(|conn| {
            repo::feeds::record_failure(
                conn,
                &FeedFetchFailure {
                    feed_id: feed.id.clone(),
                    error_code: error.code.as_str().to_string(),
                    error_message: error.user_message.clone(),
                    fetched_at: now.clone(),
                    next_fetch_at: next,
                    consecutive_failures: failures,
                },
            )?;
            repo::logs::finish(
                conn,
                log_id,
                &now,
                &repo::logs::Finished {
                    status: "error",
                    http_status: None,
                    duration_ms: elapsed_ms(began),
                    items_found: 0,
                    items_new: 0,
                    bytes: None,
                    error_code: Some(error.code.as_str().to_string()),
                    error_message: Some(error.user_message.clone()),
                },
            )
        })
    }
}

fn failure_result(feed_id: &str, error: &AppError, began: Instant) -> RefreshResult {
    RefreshResult {
        feed_id: feed_id.to_string(),
        status: RefreshStatus::Error,
        new_articles: 0,
        total_entries: 0,
        duration_ms: elapsed_ms(began),
        error_message: Some(error.user_message.clone()),
    }
}

fn elapsed_ms(began: Instant) -> i32 {
    i32::try_from(began.elapsed().as_millis()).unwrap_or(i32::MAX)
}

fn prepare_entries(feed_id: &str, parsed: &ParsedFeed, fetched_at: &str) -> Vec<Prepared> {
    let mut ordered: Vec<_> = parsed.entries.iter().collect();
    ordered.sort_by(|left, right| right.published_at.cmp(&left.published_at));

    ordered
        .into_iter()
        .take(MAX_ENTRIES)
        .map(|entry| {
            let content_html = entry
                .content_html
                .as_deref()
                .map(sanitize_body)
                .filter(|html| !html.trim().is_empty());

            let plain = content_html
                .as_deref()
                .map(to_plain_text)
                .filter(|text| !text.is_empty())
                .or_else(|| entry.summary.as_deref().map(to_plain_text))
                .unwrap_or_default();

            let summary = entry
                .summary
                .as_deref()
                .map(to_plain_text)
                .filter(|text| !text.is_empty())
                .map(|text| excerpt(&text, SUMMARY_CHARS))
                .or_else(|| Some(excerpt(&plain, SUMMARY_CHARS)).filter(|text| !text.is_empty()));

            let article_id = new_id();
            Prepared {
                article: NewArticle {
                    id: article_id.clone(),
                    url: entry.url.clone(),
                    canonical_url_hash: entry.url.as_deref().and_then(canonical_url_hash),
                    title: entry.title.clone(),
                    author: entry.author.clone(),
                    summary,
                    image_url: entry.image_url.clone(),
                    site_name: Some(parsed.title.clone()),
                    published_at: entry.published_at.clone(),
                    first_seen_at: fetched_at.to_string(),
                },
                entry: NewEntry {
                    id: new_id(),
                    feed_id: feed_id.to_string(),
                    article_id: article_id.clone(),
                    entry_key: entry.entry_key.clone(),
                    guid: entry.guid.clone(),
                    url: entry.url.clone(),
                    title: entry.title.clone(),
                    summary: entry.summary.as_deref().map(to_plain_text),
                    author: entry.author.clone(),
                    published_at: entry.published_at.clone(),
                    fetched_at: fetched_at.to_string(),
                    created_at: fetched_at.to_string(),
                },
                word_count: word_count(&plain),
                content_html,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(title: &str, published: Option<&str>) -> feedora_feed::ParsedEntry {
        feedora_feed::ParsedEntry {
            entry_key: format!("g:{title}"),
            guid: Some(title.to_string()),
            url: None,
            title: title.to_string(),
            summary: None,
            author: None,
            published_at: published.map(str::to_string),
            content_html: None,
            image_url: None,
        }
    }

    fn feed(entries: Vec<feedora_feed::ParsedEntry>) -> feedora_feed::ParsedFeed {
        feedora_feed::ParsedFeed {
            title: "Source".into(),
            site_url: None,
            description: None,
            icon_url: None,
            kind: feedora_feed::FeedKind::Rss,
            entries,
        }
    }

    #[test]
    fn prepare_entries_takes_newest_first() {
        let parsed = feed(vec![
            entry("old", Some("2020-01-01T00:00:00.000Z")),
            entry("new", Some("2026-01-01T00:00:00.000Z")),
            entry("undated", None),
        ]);
        let prepared = prepare_entries("f1", &parsed, "2026-12-01T00:00:00.000Z");
        let titles: Vec<&str> = prepared
            .iter()
            .map(|item| item.article.title.as_str())
            .collect();
        assert_eq!(titles, vec!["new", "old", "undated"]);
    }

    #[test]
    fn prepare_entries_caps_at_max_entries() {
        let parsed = feed(
            (0..MAX_ENTRIES + 10)
                .map(|index| entry(&format!("t{index}"), None))
                .collect(),
        );
        assert_eq!(
            prepare_entries("f1", &parsed, "2026-12-01T00:00:00.000Z").len(),
            MAX_ENTRIES
        );
    }

    #[test]
    fn backoff_grows_and_is_capped() {
        assert_eq!(backoff_minutes(60, 0), 60);
        assert_eq!(backoff_minutes(60, 1), 120);
        assert_eq!(backoff_minutes(60, 2), 240);
        assert_eq!(
            backoff_minutes(60, 3),
            360,
            "480 exceeds the 6-hour cap and is clamped to 360"
        );
        assert_eq!(backoff_minutes(60, 99), 360, "6-hour cap");
        assert_eq!(
            backoff_minutes(1, 1),
            10,
            "minimum interval falls back to 5 minutes"
        );
    }
}
