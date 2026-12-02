mod fetch;
mod store;

use std::time::Instant;

use feedora_db::repo::{self, FeedFetchSuccess};
use feedora_feed::{Conditional, Fetched};
use feedora_shared::{AppError, AppResult, now_utc_iso};
use futures_util::stream::{self, StreamExt};

use crate::Core;
use crate::types::{RefreshResult, RefreshStatus};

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
            Ok(Fetched::NotModified) => self.finish_not_modified(feed_id, &feed, log_id, began),
            Ok(Fetched::Ok(response)) => self.finish_ok(feed_id, &feed, log_id, began, response),
            Err(error) => {
                self.record_failure(&feed, &error, log_id, began)?;
                Ok(failure_result(feed_id, &error, began))
            }
        }
    }

    fn finish_not_modified(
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
        let inserted = self.ingest(feed_id, &parsed)?;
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
        let due = feeds.into_iter().filter(|feed| {
            !is_backing_off(
                feed.last_status.as_deref(),
                feed.next_fetch_at.as_deref(),
                &now,
            )
        });

        let results = stream::iter(due)
            .map(|feed| async move {
                let result = self.refresh(&feed.id).await;
                (feed, result)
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
    use super::*;

    const NOW: &str = "2026-12-02T12:00:00.000Z";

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
