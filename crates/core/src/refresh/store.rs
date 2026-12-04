use std::collections::HashSet;

use feedora_article::{sanitize_body, to_plain_text, word_count};
use feedora_db::repo::{self, NewArticle, NewEntry};
use feedora_feed::{ParsedEntry, ParsedFeed};
use feedora_shared::{AppError, AppResult, canonical_url_hash, excerpt, new_id, now_utc_iso};

use crate::Core;

const MAX_ENTRIES: usize = 200;

/// How many of a feed's newest stored entries are re-read for a body that grew. A feed
/// that fixes an excerpt into a full post offers the same entry key again; re-reading
/// every key would pay the sanitising cost a routine refresh is designed to avoid, so
/// the window is small and older entries wait for a new item to arrive.
const MAX_CONTENT_UPGRADES: usize = 10;

const SUMMARY_CHARS: usize = 240;

struct Prepared {
    article: NewArticle,
    entry_key: String,
    content_html: Option<String>,
    word_count: i32,
}

/// One entry whose stored text may be replaced: the article row already exists, so
/// only the body is at stake.
struct ContentUpgrade {
    entry_key: String,
    content_html: String,
    word_count: i32,
}

/// What one refresh would do with this feed: entries to add, and bodies to re-read.
struct IngestPlan {
    fresh: Vec<Prepared>,
    upgrades: Vec<ContentUpgrade>,
}

impl IngestPlan {
    fn is_empty(&self) -> bool {
        self.fresh.is_empty() && self.upgrades.is_empty()
    }
}

impl Core {
    /// Asks which keys are already stored (or were just deleted) before preparing
    /// anything: sanitising and text extraction are the expensive half, and a routine
    /// refresh inserts none.
    fn plan_ingest(
        &self,
        feed_id: &str,
        parsed: &ParsedFeed,
        fetched_at: &str,
    ) -> AppResult<IngestPlan> {
        let cutoff = crate::storage::evicted_cutoff();
        let (existing, tombstoned, replaceable) = self.db.with_conn(|conn| {
            Ok((
                repo::entries::keys(conn, feed_id)?,
                repo::evicted::keys_since(conn, feed_id, &cutoff)?,
                repo::entries::keys_with_replaceable_body(conn, feed_id)?,
            ))
        })?;
        Ok(IngestPlan {
            fresh: prepare_entries(parsed, fetched_at, &existing, &tombstoned),
            upgrades: prepare_upgrades(parsed, fetched_at, &existing, &replaceable),
        })
    }

    pub fn ingest(&self, feed_id: &str, parsed: &ParsedFeed) -> AppResult<i32> {
        let fetched_at = now_utc_iso();
        let plan = self.plan_ingest(feed_id, parsed, &fetched_at)?;
        if plan.is_empty() {
            return Ok(0);
        }
        let IngestPlan { fresh, upgrades } = plan;

        let inserted = self.db.with_conn(|conn| {
            let tx = conn.unchecked_transaction().map_err(|source| {
                AppError::database("Could not start a database transaction").with_source(source)
            })?;

            // Both loops store a body the same way; only the row they hang it on differs.
            let write_body = |article_id: &str, html: Option<&str>, words: i32| -> AppResult<()> {
                let Some(html) = html else {
                    return Ok(());
                };
                if should_replace(repo::articles::content_stats(&tx, article_id)?, words) {
                    repo::articles::save_content(
                        &tx,
                        article_id,
                        html,
                        "feed",
                        words,
                        &fetched_at,
                    )?;
                }
                Ok(())
            };

            let mut inserted = 0i32;
            for item in &fresh {
                if repo::entries::exists(&tx, feed_id, &item.entry_key)? {
                    continue;
                }
                let article_id = repo::articles::insert_or_get(&tx, &item.article)?;
                write_body(&article_id, item.content_html.as_deref(), item.word_count)?;
                let entry = NewEntry::new(feed_id, &article_id, &item.entry_key, &fetched_at);
                if repo::entries::insert(&tx, &entry)? {
                    inserted += 1;
                }
            }

            for upgrade in &upgrades {
                let Some(article_id) = repo::entries::article_id(&tx, feed_id, &upgrade.entry_key)?
                else {
                    continue;
                };
                write_body(&article_id, Some(&upgrade.content_html), upgrade.word_count)?;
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

/// A refresh may only replace a stored body with a better one.
///
/// The same article can arrive from two feeds: the site's own feed and an aggregator
/// that carries an excerpt. Whichever refreshed last used to win, so a teaser could
/// overwrite the full text permanently (the entry key then blocks a re-store). The
/// rule is "longer wins", and a page the reader extracted is never replaced at all.
fn should_replace(existing: Option<repo::ContentStats>, words: i32) -> bool {
    match existing {
        None => true,
        Some(stats) if stats.source == "readability" => false,
        Some(stats) => stats.word_count.unwrap_or(0) < words,
    }
}

/// Newest first, the order both the store cap and the upgrade window rely on.
fn newest_first(parsed: &ParsedFeed) -> Vec<&ParsedEntry> {
    let mut ordered: Vec<_> = parsed.entries.iter().collect();
    ordered.sort_by(|left, right| right.published_at.cmp(&left.published_at));
    ordered
}

fn prepare_entries(
    parsed: &ParsedFeed,
    fetched_at: &str,
    existing: &HashSet<String>,
    tombstoned: &HashSet<String>,
) -> Vec<Prepared> {
    newest_first(parsed)
        .into_iter()
        // The cap keeps the newest slice of the feed; skipping happens inside it, so a
        // feed that already stored those entries never walks further back in history.
        .take(MAX_ENTRIES)
        .filter(|entry| {
            !existing.contains(&entry.entry_key) && !tombstoned.contains(&entry.entry_key)
        })
        .map(|entry| prepare_entry(&parsed.title, entry, fetched_at))
        .collect()
}

/// Entries the feed offers again with text the store may want: they already exist, and
/// their body came from a feed rather than from page extraction.
fn prepare_upgrades(
    parsed: &ParsedFeed,
    fetched_at: &str,
    existing: &HashSet<String>,
    replaceable: &HashSet<String>,
) -> Vec<ContentUpgrade> {
    newest_first(parsed)
        .into_iter()
        .filter(|entry| {
            existing.contains(&entry.entry_key) && replaceable.contains(&entry.entry_key)
        })
        .take(MAX_CONTENT_UPGRADES)
        .filter_map(|entry| {
            let prepared = prepare_entry(&parsed.title, entry, fetched_at);
            Some(ContentUpgrade {
                entry_key: prepared.entry_key,
                content_html: prepared.content_html?,
                word_count: prepared.word_count,
            })
        })
        .collect()
}

fn prepare_entry(site_name: &str, entry: &ParsedEntry, fetched_at: &str) -> Prepared {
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
            id: article_id,
            url: entry.url.clone(),
            canonical_url_hash: entry.url.as_deref().and_then(canonical_url_hash),
            title: entry.title.clone(),
            author: entry.author.clone(),
            summary,
            image_url: entry.image_url.clone(),
            site_name: Some(site_name.to_string()),
            published_at: entry.published_at.clone(),
            first_seen_at: fetched_at.to_string(),
        },
        entry_key: entry.entry_key.clone(),
        word_count: word_count(&plain),
        content_html,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(title: &str, published: Option<&str>) -> ParsedEntry {
        ParsedEntry {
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

    fn feed(entries: Vec<ParsedEntry>) -> ParsedFeed {
        ParsedFeed {
            title: "Source".into(),
            site_url: None,
            description: None,
            icon_url: None,
            kind: feedora_feed::FeedKind::Rss,
            entries,
        }
    }

    const AT: &str = "2026-12-01T00:00:00.000Z";

    /// The same call the store makes, without the timestamp every test shares.
    fn prepare(
        parsed: &ParsedFeed,
        existing: &HashSet<String>,
        tombstoned: &HashSet<String>,
    ) -> Vec<Prepared> {
        prepare_entries(parsed, AT, existing, tombstoned)
    }

    fn stats(source: &str, words: Option<i32>) -> repo::ContentStats {
        repo::ContentStats {
            source: source.to_string(),
            word_count: words,
        }
    }

    #[test]
    fn prepare_entries_takes_newest_first() {
        let parsed = feed(vec![
            entry("old", Some("2020-01-01T00:00:00.000Z")),
            entry("new", Some("2026-01-01T00:00:00.000Z")),
            entry("undated", None),
        ]);
        let prepared = prepare(&parsed, &HashSet::new(), &HashSet::new());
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
        let prepared = prepare(&parsed, &existing, &HashSet::new());
        assert_eq!(prepared.len(), 1);
        assert_eq!(prepared[0].article.title, "new");
    }

    #[test]
    fn prepare_entries_leaves_evicted_keys_alone() {
        let parsed = feed(vec![entry("deleted", None), entry("new", None)]);
        let tombstoned = HashSet::from(["g:deleted".to_string()]);
        let prepared = prepare(&parsed, &HashSet::new(), &tombstoned);
        assert_eq!(
            prepared.len(),
            1,
            "an evicted entry must not be stored again just to be evicted again"
        );
        assert_eq!(prepared[0].article.title, "new");
    }

    fn entries_with_bodies(count: usize) -> ParsedFeed {
        feed(
            (0..count)
                .map(|index| ParsedEntry {
                    content_html: Some("<p>body</p>".to_string()),
                    ..entry(&format!("t{index}"), Some(AT))
                })
                .collect(),
        )
    }

    #[test]
    fn a_body_only_grows() {
        assert!(should_replace(None, 0), "nothing stored yet");
        assert!(
            should_replace(Some(stats("feed", Some(10))), 12),
            "a longer feed body replaces the shorter one"
        );
        assert!(
            !should_replace(Some(stats("feed", Some(10))), 10),
            "the same length is not an improvement"
        );
        assert!(
            !should_replace(Some(stats("feed", Some(10))), 4),
            "an aggregator teaser must not shorten the site's full text"
        );
        assert!(
            should_replace(Some(stats("feed", None)), 12),
            "a body of unknown length (a pre-002 row) is treated as empty"
        );
        assert!(
            !should_replace(Some(stats("readability", Some(10))), 400),
            "a page the reader extracted is never replaced by feed text"
        );
    }

    #[test]
    fn prepare_entries_caps_at_max_entries() {
        assert_eq!(
            prepare(
                &entries_with_bodies(MAX_ENTRIES + 10),
                &HashSet::new(),
                &HashSet::new()
            )
            .len(),
            MAX_ENTRIES
        );
    }

    #[test]
    fn upgrades_cover_the_newest_stored_entries_only() {
        let parsed = entries_with_bodies(MAX_CONTENT_UPGRADES + 5);
        let stored: HashSet<String> = parsed
            .entries
            .iter()
            .map(|entry| entry.entry_key.clone())
            .collect();
        assert_eq!(
            prepare_upgrades(&parsed, AT, &stored, &stored).len(),
            MAX_CONTENT_UPGRADES,
            "the upgrade window is bounded so a refresh stays cheap"
        );

        // An entry the feed sends without content has nothing to upgrade.
        let bare = feed(vec![entry("t", Some(AT))]);
        let key = HashSet::from(["g:t".to_string()]);
        assert!(prepare_upgrades(&bare, AT, &key, &key).is_empty());
    }
}
