mod fetch;
mod progress;
mod store;

pub use progress::RefreshListener;

use std::sync::Arc;
use std::sync::atomic::{AtomicI32, Ordering};
use std::time::Instant;

use feedora_db::repo::{self, FeedFetchSuccess};
use feedora_feed::{Conditional, Fetched};
use feedora_shared::{AppError, AppResult, now_utc_iso};
use futures_util::stream::{self, StreamExt};

use crate::Core;
use crate::types::{RefreshProgress, RefreshResult, RefreshStatus};

/// Three at a time: polite to sites we do not own, and low enough that the single
/// SQLite connection is never what the batch waits on.
const REFRESH_CONCURRENCY: usize = 3;

struct FetchLog {
    log_id: i64,
    began: Instant,
    inserted: i32,
}

impl Core {
    pub async fn refresh(&self, feed_id: &str) -> AppResult<RefreshResult> {
        let feed = self
            .db
            .with_conn(|conn| repo::feeds::get(conn, feed_id))?
            .ok_or_else(|| AppError::not_found("This feed no longer exists"))?;

        let started_at = now_utc_iso();
        let log_id = self
            .db
            .with_conn(|conn| repo::logs::start(conn, feed_id, &started_at))?;
        let began = Instant::now();

        let conditional = Conditional {
            etag: feed.etag.clone(),
            last_modified: feed.last_modified.clone(),
        };

        match self
            .http
            .fetch(&feed.url_normalized, Some(&conditional))
            .await
        {
            Ok(Fetched::NotModified) => {
                self.finish_not_modified(feed_id, &feed, log_id, began)
                    .await
            }
            Ok(Fetched::Ok(response)) => self.finish_ok(feed_id, &feed, log_id, began, response),
            Err(error) => {
                self.record_failure(&feed, &error, log_id, began)?;
                Ok(failure_result(feed_id, &error, began))
            }
        }
    }

    /// A `304` only means "you already have this" while the local copy exists. The
    /// storage cap and the purge drop articles but keep the feed row's validators,
    /// so trusting the `304` blindly leaves such a feed empty until the site itself
    /// publishes a change. An empty feed therefore asks again without validators.
    async fn finish_not_modified(
        &self,
        feed_id: &str,
        feed: &repo::FeedRow,
        log_id: i64,
        began: Instant,
    ) -> AppResult<RefreshResult> {
        if !self.local_library_is_empty(feed_id)? {
            return self.record_not_modified(feed_id, feed, log_id, began);
        }

        match self.http.fetch(&feed.url_normalized, None).await {
            Ok(Fetched::Ok(response)) => self.finish_ok(feed_id, feed, log_id, began, response),
            // Answering `304` to an unconditional request means the same thing: nothing new.
            Ok(Fetched::NotModified) => self.record_not_modified(feed_id, feed, log_id, began),
            Err(error) => {
                self.record_failure(feed, &error, log_id, began)?;
                Ok(failure_result(feed_id, &error, began))
            }
        }
    }

    fn local_library_is_empty(&self, feed_id: &str) -> AppResult<bool> {
        Ok(!self
            .db
            .with_conn(|conn| repo::entries::any(conn, feed_id))?)
    }

    fn record_not_modified(
        &self,
        feed_id: &str,
        feed: &repo::FeedRow,
        log_id: i64,
        began: Instant,
    ) -> AppResult<RefreshResult> {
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

    fn finish_ok(
        &self,
        feed_id: &str,
        feed: &repo::FeedRow,
        log_id: i64,
        began: Instant,
        response: feedora_feed::FetchResponse,
    ) -> AppResult<RefreshResult> {
        let parsed = match feedora_feed::parse_feed(
            &response.body,
            response.content_type.as_deref(),
            Some(&response.final_url),
        ) {
            Ok(parsed) => parsed,
            Err(error) => {
                self.record_failure(feed, &error, log_id, began)?;
                return Ok(failure_result(feed_id, &error, began));
            }
        };

        let total_entries = parsed.entries.len() as i32;
        // Sanitising and text extraction are CPU-bound: keep them off the worker that
        // is also serving IPC while this refresh runs.
        let inserted = crate::cpu_bound(|| self.ingest(feed_id, &parsed))?;
        let log = FetchLog {
            log_id,
            began,
            inserted,
        };
        self.record_fetch(feed_id, feed, &response, &parsed, log)?;
        // A full library only grows here, and a failed trim must not fail a refresh
        // that already stored its articles.
        if let Err(error) = self.enforce_storage_limit() {
            tracing::warn!(error = %error.message, "could not enforce the storage limit");
        }

        Ok(RefreshResult {
            feed_id: feed_id.to_string(),
            status: RefreshStatus::Ok,
            new_articles: inserted,
            total_entries,
            duration_ms: elapsed_ms(began),
            error_message: None,
        })
    }

    fn record_fetch(
        &self,
        feed_id: &str,
        feed: &repo::FeedRow,
        response: &feedora_feed::FetchResponse,
        parsed: &feedora_feed::ParsedFeed,
        log: FetchLog,
    ) -> AppResult<()> {
        let now = now_utc_iso();
        let total_entries = parsed.entries.len() as i32;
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
                    next_fetch_at: crate::next_fetch_at(i64::from(feed.fetch_interval_minutes)),
                },
            )?;
            repo::logs::finish(
                conn,
                log.log_id,
                &now,
                &repo::logs::Finished {
                    status: "ok",
                    http_status: Some(i32::from(response.status)),
                    duration_ms: elapsed_ms(log.began),
                    items_found: total_entries,
                    items_new: log.inserted,
                    bytes: Some(response.body.len() as i32),
                    error_code: None,
                    error_message: None,
                },
            )
        })
    }

    pub async fn refresh_all(&self) -> AppResult<Vec<RefreshResult>> {
        let feeds = self.db.with_conn(repo::feeds::list)?;
        let now = now_utc_iso();
        let due: Vec<_> = feeds
            .into_iter()
            .filter(|feed| {
                !is_backing_off(
                    feed.last_status.as_deref(),
                    feed.next_fetch_at.as_deref(),
                    &now,
                )
            })
            .collect();
        // Every feed of the run is announced before the first one starts, so the
        // header can show `0/10` from the click rather than from the first answer.
        let total = i32::try_from(due.len()).unwrap_or(i32::MAX);
        let finished = Arc::new(AtomicI32::new(0));
        for feed in &due {
            self.notify_refresh(RefreshProgress::step(&feed.id, 0, total, true));
        }

        let results = stream::iter(due)
            .map(|feed| {
                let finished = Arc::clone(&finished);
                async move {
                    let result = self.refresh(&feed.id).await;
                    // The count is the number *finished*, so two lanes cannot both
                    // claim the same step.
                    let done = finished.fetch_add(1, Ordering::SeqCst) + 1;
                    self.notify_refresh(RefreshProgress::step(&feed.id, done, total, false));
                    (feed, result)
                }
            })
            .buffer_unordered(REFRESH_CONCURRENCY)
            .map(|(feed, result)| match result {
                Ok(result) => result,
                Err(error) => {
                    tracing::warn!(feed_id = %feed.id, error = %error.message, "refresh failed");
                    RefreshResult {
                        feed_id: feed.id,
                        status: RefreshStatus::Error,
                        new_articles: 0,
                        total_entries: 0,
                        duration_ms: 0,
                        error_message: Some(error.user_message),
                    }
                }
            })
            .collect::<Vec<_>>()
            .await;

        Ok(results)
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

// A bulk refresh honours the error backoff; refreshing one feed by hand does not,
// because that click is exactly the user asking to retry now.
fn is_backing_off(last_status: Option<&str>, next_fetch_at: Option<&str>, now: &str) -> bool {
    last_status == Some("error") && next_fetch_at.is_some_and(|next| next > now)
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use feedora_db::Database;

    use super::*;

    const NOW: &str = "2026-12-02T12:00:00.000Z";

    fn core_with_one_stored_article() -> Core {
        let db = Database::open_in_memory().expect("in-memory db");
        db.migrate().expect("migrate");
        db.with_conn(|conn| {
            repo::feeds::insert(
                conn,
                &repo::NewFeed {
                    id: "f1".into(),
                    url: "https://example.com/feed".into(),
                    url_normalized: "https://example.com/feed".into(),
                    site_url: None,
                    title: "Example".into(),
                    description: None,
                    icon_url: None,
                    feed_type: "rss".into(),
                    created_at: "2026-12-02T00:00:00.000Z".into(),
                },
            )?;
            let when = "2026-12-02T00:00:00.000Z".to_string();
            let article_id = repo::articles::insert_or_get(
                conn,
                &repo::NewArticle {
                    id: "a1".into(),
                    url: Some("https://example.com/1".into()),
                    canonical_url_hash: Some("hash-1".into()),
                    title: "Post".into(),
                    author: None,
                    summary: None,
                    image_url: None,
                    site_name: Some("Example".into()),
                    published_at: Some(when.clone()),
                    first_seen_at: when.clone(),
                },
            )?;
            repo::entries::insert(
                conn,
                &repo::NewEntry {
                    id: "e1".into(),
                    feed_id: "f1".into(),
                    article_id,
                    entry_key: "key-1".into(),
                    fetched_at: when.clone(),
                    created_at: when,
                },
            )?;
            Ok(())
        })
        .expect("seed one article");
        Core::new(Arc::new(db)).expect("core")
    }

    #[test]
    fn a_purged_feed_asks_the_server_again() {
        let core = core_with_one_stored_article();
        assert!(!core.local_library_is_empty("f1").expect("read entries"));

        core.purge_unstarred_articles().expect("purge");
        assert!(
            core.local_library_is_empty("f1").expect("read entries"),
            "a feed emptied by the purge must not trust the 304 it still gets"
        );
    }

    #[test]
    fn erroring_feeds_wait_out_their_backoff() {
        assert!(is_backing_off(
            Some("error"),
            Some("2026-12-02T13:00:00.000Z"),
            NOW
        ));
    }

    #[test]
    fn healthy_and_expired_feeds_are_fetched() {
        assert!(!is_backing_off(
            Some("ok"),
            Some("2026-12-02T13:00:00.000Z"),
            NOW
        ));
        assert!(!is_backing_off(
            Some("error"),
            Some("2026-12-02T11:00:00.000Z"),
            NOW
        ));
        assert!(!is_backing_off(Some("error"), None, NOW));
        assert!(!is_backing_off(None, None, NOW));
    }
}
