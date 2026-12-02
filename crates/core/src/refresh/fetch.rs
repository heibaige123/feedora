use std::time::Instant;

use feedora_db::repo::{self, FeedFetchFailure, FeedRow};
use feedora_shared::{AppError, AppResult, iso_after_minutes, now_utc_iso};

use super::elapsed_ms;
use crate::Core;

pub(crate) fn backoff_minutes(interval_minutes: i64, consecutive_failures: i64) -> i64 {
    let base = interval_minutes.max(5);
    let exponent = consecutive_failures.clamp(0, 6);
    (base.saturating_mul(1 << exponent)).min(6 * 60)
}

impl Core {
    pub(super) fn record_failure(
        &self,
        feed: &FeedRow,
        error: &AppError,
        log_id: i64,
        began: Instant,
    ) -> AppResult<()> {
        let now = now_utc_iso();
        let failures = feed.consecutive_failures + 1;
        let next = iso_after_minutes(backoff_minutes(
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

#[cfg(test)]
mod tests {
    use super::*;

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
