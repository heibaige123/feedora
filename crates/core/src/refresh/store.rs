use std::collections::HashSet;

use feedora_article::{sanitize_body, to_plain_text, word_count};
use feedora_db::repo::{self, NewArticle, NewEntry};
use feedora_feed::ParsedFeed;
use feedora_shared::{AppError, AppResult, canonical_url_hash, excerpt, new_id, now_utc_iso};

use crate::Core;

const MAX_ENTRIES: usize = 200;

const SUMMARY_CHARS: usize = 240;

struct Prepared {
    article: NewArticle,
    entry: NewEntry,
    content_html: Option<String>,
    word_count: i32,
}

impl Core {
    pub fn ingest(&self, feed_id: &str, parsed: &ParsedFeed) -> AppResult<i32> {
        let fetched_at = now_utc_iso();
        // Ask which keys are already stored before preparing anything: sanitising and
        // text extraction are the expensive half, and a routine refresh inserts none.
        let existing = self
            .db
            .with_conn(|conn| repo::entries::keys(conn, feed_id))?;
        let prepared = prepare_entries(feed_id, parsed, &fetched_at, &existing);
        if prepared.is_empty() {
            return Ok(0);
        }

        let inserted = self.db.with_conn(|conn| {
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
                    article_id,
                    entry_key: item.entry.entry_key.clone(),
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
        })?;
        if inserted > 0 {
            self.notify_changes();
        }
        Ok(inserted)
    }
}

fn prepare_entries(
    feed_id: &str,
    parsed: &ParsedFeed,
    fetched_at: &str,
    existing: &HashSet<String>,
) -> Vec<Prepared> {
    let mut ordered: Vec<_> = parsed.entries.iter().collect();
    ordered.sort_by(|left, right| right.published_at.cmp(&left.published_at));

    ordered
        .into_iter()
        // The cap keeps the newest slice of the feed; skipping happens inside it, so a
        // feed that already stored those entries never walks further back in history.
        .take(MAX_ENTRIES)
        .filter(|entry| !existing.contains(&entry.entry_key))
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
                    article_id,
                    entry_key: entry.entry_key.clone(),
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
        let prepared = prepare_entries("f1", &parsed, "2026-12-01T00:00:00.000Z", &HashSet::new());
        let titles: Vec<&str> = prepared
            .iter()
            .map(|item| item.article.title.as_str())
            .collect();
        assert_eq!(titles, vec!["new", "old", "undated"]);
    }

    #[test]
    fn prepare_entries_skips_keys_that_already_exist() {
        let parsed = feed(vec![entry("new", None), entry("seen", None)]);
        let existing = HashSet::from(["g:seen".to_string()]);
        let prepared = prepare_entries("f1", &parsed, "2026-12-01T00:00:00.000Z", &existing);
        assert_eq!(prepared.len(), 1);
        assert_eq!(prepared[0].article.title, "new");
    }

    #[test]
    fn prepare_entries_caps_at_max_entries() {
        let parsed = feed(
            (0..MAX_ENTRIES + 10)
                .map(|index| entry(&format!("t{index}"), None))
                .collect(),
        );
        assert_eq!(
            prepare_entries("f1", &parsed, "2026-12-01T00:00:00.000Z", &HashSet::new()).len(),
            MAX_ENTRIES
        );
    }
}
