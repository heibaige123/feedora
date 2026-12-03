//! Bodies that the feed did not ship.
//!
//! Feeds sometimes carry the whole article and sometimes only a teaser; when they
//! carry neither, the reader falls back to fetching the article page and running the
//! readability pass. That costs a network round trip plus an HTML parse, which is far
//! too slow to sit between a click and a rendered article, so the detail is returned
//! from the database first and the body arrives afterwards (see
//! [`Core::ensure_body`](crate::Core::ensure_body) and the `feedora://article-body`
//! event the shell emits).
//!
//! Because a page can also fail forever (timeout, login wall, script-only shell),
//! every attempt is remembered with a due time: the reader retries a stalled host
//! with a widening backoff instead of paying for it on every open.

use feedora_shared::time::{iso_after_minutes, parse_iso};
use feedora_shared::{AppError, AppResult, now_utc_iso};

use crate::Core;
use crate::repo;
use crate::repo::body_attempts::Attempt;

/// First retry, then an hour, then a day: enough to ride out an outage, cheap
/// enough that a page fixed on the site recovers without user action.
const RETRY_MINUTES: [i64; 3] = [10, 60, 24 * 60];

/// Server HTML that is a login wall instead of the article. Measured on x.com: every
/// status page extracted as "Log in or sign up for X", so a fetch can only replace
/// the feed's own post text with worse text. Matching is by host suffix, which also
/// covers `mobile.x.com` and friends.
const LOGIN_WALL_HOSTS: [&str; 2] = ["x.com", "twitter.com"];

/// True when fetching this URL cannot produce the article body.
pub fn is_login_wall(url: &str) -> bool {
    let Ok(parsed) = feedora_feed::ensure_public_url(url) else {
        return false;
    };
    matches_login_wall_host(parsed.host_str())
}

fn matches_login_wall_host(host: Option<&str>) -> bool {
    let Some(host) = host.map(str::to_ascii_lowercase) else {
        return false;
    };
    let bare = host.strip_prefix("www.").unwrap_or(&host);
    // `x.com.evil.example` is not x.com: the suffix has to start a label.
    LOGIN_WALL_HOSTS.iter().any(|wall| {
        bare == *wall
            || bare
                .strip_suffix(wall)
                .is_some_and(|prefix| prefix.ends_with('.'))
    })
}

/// The URL this article's body could be fetched from, or `None` when a request
/// cannot pay off (no link, or a page that only serves a login wall).
fn fetchable_url(detail: &repo::ArticleDetail) -> Option<&str> {
    let url = detail.article.url.as_deref()?;
    (!is_login_wall(url)).then_some(url)
}

/// How long to wait after the given number of failures.
pub fn retry_minutes(attempts: i32) -> i64 {
    let index = usize::try_from(attempts.max(1))
        .unwrap_or(RETRY_MINUTES.len())
        .saturating_sub(1)
        .min(RETRY_MINUTES.len() - 1);
    RETRY_MINUTES[index]
}

/// What happened to one body fetch, for the callers that care to log it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BodyFetched {
    /// The page was fetched, extracted and stored.
    Stored,
    /// A body was already on disk (a prefetch won the race).
    AlreadyStored,
    /// The backoff or another in-flight fetch holds this article back.
    Deferred,
    /// Nothing to fetch: no article URL, or a page that only serves a login wall.
    Unavailable,
    /// The fetch ran and produced nothing usable; the retry clock is now running.
    Failed,
}

/// "The body of this article changed." The shell turns it into one window event; the
/// core stays free of UI knowledge, exactly like the change listener.
pub type BodyListener = std::sync::Arc<dyn Fn(&BodyEvent) + Send + Sync>;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BodyEvent {
    pub article_id: String,
    /// False when the fetch failed: the reader can stop waiting and show the excerpt.
    pub stored: bool,
}

impl Core {
    pub fn observe_bodies(&self, listener: BodyListener) {
        *self
            .on_body
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(listener);
    }

    fn notify_body(&self, event: &BodyEvent) {
        let listener = self
            .on_body
            .lock()
            .ok()
            .and_then(|registered| registered.clone());
        if let Some(listener) = listener {
            listener(event);
        }
    }

    /// True when the reader should expect this body to arrive after the detail.
    pub(crate) fn body_pending(&self, detail: &repo::ArticleDetail) -> AppResult<bool> {
        if detail.content_html.is_some() || fetchable_url(detail).is_none() {
            return Ok(false);
        }
        Ok(match self.stored_attempt(&detail.article.id)? {
            Some(attempt) => is_due(&attempt, &now_utc_iso()),
            None => true,
        })
    }

    fn stored_attempt(&self, article_id: &str) -> AppResult<Option<Attempt>> {
        self.db
            .with_conn(|conn| repo::body_attempts::get(conn, article_id))
    }

    /// Fetches and stores one body when the policy allows it. Calling it for an
    /// article that already has a body (the prefetch path) costs one SELECT.
    ///
    /// The caller decides whether to await this: the window spawns it and listens
    /// for [`BodyEvent`], the agent API awaits it because it has nowhere to listen.
    pub async fn ensure_body(&self, article_id: &str) -> AppResult<BodyFetched> {
        let detail = self
            .db
            .with_conn(|conn| repo::articles::get(conn, article_id))?
            .ok_or_else(|| AppError::not_found("This article no longer exists"))?;

        if detail.content_html.is_some() {
            return Ok(BodyFetched::AlreadyStored);
        }
        let Some(url) = fetchable_url(&detail).map(str::to_string) else {
            return Ok(BodyFetched::Unavailable);
        };

        let now = now_utc_iso();
        let previous = self.stored_attempt(article_id)?;
        if let Some(attempt) = &previous
            && !is_due(attempt, &now)
        {
            return Ok(BodyFetched::Deferred);
        }
        if !self.begin_body_fetch(article_id) {
            return Ok(BodyFetched::Deferred);
        }

        let outcome = self.fetch_body(article_id, &url).await;
        self.end_body_fetch(article_id);

        match outcome {
            Ok(()) => {
                self.db
                    .with_conn(|conn| repo::body_attempts::clear(conn, article_id))?;
                self.notify_body(&BodyEvent {
                    article_id: article_id.to_string(),
                    stored: true,
                });
                Ok(BodyFetched::Stored)
            }
            Err(error) => {
                self.record_body_failure(article_id, previous, &now, &error);
                Ok(BodyFetched::Failed)
            }
        }
    }

    /// Bookkeeping for a failed fetch. It never fails the caller: the reader has
    /// already been told the body is not coming, and a write error must not turn
    /// that into an error toast.
    fn record_body_failure(
        &self,
        article_id: &str,
        previous: Option<Attempt>,
        now: &str,
        error: &AppError,
    ) {
        tracing::info!(
            error = %error.message,
            article_id,
            "could not extract an article body"
        );
        let attempts = previous.map_or(0, |attempt| attempt.attempts);
        let due = next_attempt_at(attempts + 1);
        let recorded = self.db.with_conn(|conn| {
            repo::body_attempts::record_failure(
                conn,
                article_id,
                now,
                &due,
                Some(&error.user_message),
            )
        });
        if let Err(bookkeeping) = recorded {
            tracing::warn!(
                error = %bookkeeping.message,
                article_id,
                "could not record a failed body fetch"
            );
        }
        self.notify_body(&BodyEvent {
            article_id: article_id.to_string(),
            stored: false,
        });
    }

    async fn fetch_body(&self, article_id: &str, url: &str) -> AppResult<()> {
        let page = self.http.fetch_page(url).await?;
        let html = page.text();
        let extracted = feedora_article::extract_readable(&html, url).map_err(|source| {
            AppError::parse("Could not extract text from this article page").with_source(source)
        })?;
        let clean = feedora_article::sanitize_body(&extracted);
        if clean.trim().is_empty() {
            return Err(AppError::parse("This article page has no readable text"));
        }
        let words = feedora_article::word_count(&feedora_article::to_plain_text(&clean));
        self.db.with_conn(|conn| {
            repo::articles::save_content(
                conn,
                article_id,
                &clean,
                "readability",
                words,
                &now_utc_iso(),
            )
        })?;
        Ok(())
    }

    /// False when another task is already fetching this article: two fetches of the
    /// same page would race, and only one of them could report the outcome.
    fn begin_body_fetch(&self, article_id: &str) -> bool {
        let mut busy = self
            .bodies_in_flight
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        busy.insert(article_id.to_string())
    }

    fn end_body_fetch(&self, article_id: &str) {
        let mut busy = self
            .bodies_in_flight
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        busy.remove(article_id);
    }
}

/// True when the stored attempt no longer holds the next fetch back. An unparsable
/// timestamp counts as due: a broken row must not make a body unreachable forever.
pub fn is_due(attempt: &Attempt, now: &str) -> bool {
    let (Some(next), Some(now)) = (parse_iso(&attempt.next_attempt_at), parse_iso(now)) else {
        return true;
    };
    next <= now
}

/// The ISO due time a failure at `now` earns.
pub fn next_attempt_at(attempts: i32) -> String {
    iso_after_minutes(retry_minutes(attempts))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn attempt(next: &str) -> Attempt {
        Attempt {
            attempts: 1,
            last_attempt_at: "2026-12-03T00:00:00.000Z".to_string(),
            next_attempt_at: next.to_string(),
            last_error: None,
        }
    }

    #[test]
    fn known_login_walls_are_skipped_with_their_subdomains() {
        for url in [
            "https://x.com/AnthropicAI/status/1",
            "https://www.x.com/AnthropicAI/status/1",
            "https://mobile.twitter.com/someone/status/1",
        ] {
            assert!(
                is_login_wall(url),
                "{url} should be recognised as a login wall"
            );
        }
    }

    #[test]
    fn a_lookalike_host_is_not_a_login_wall() {
        for url in [
            "https://x.com.evil.example/post",
            "https://notx.com/post",
            "https://example.com/x.com/post",
        ] {
            assert!(!is_login_wall(url), "{url} is not x.com");
        }
    }

    #[test]
    fn an_unparsable_url_is_fetched_and_fails_later() {
        assert!(!is_login_wall("not a url"));
    }

    #[test]
    fn the_backoff_widens_and_then_holds() {
        assert_eq!(retry_minutes(1), 10);
        assert_eq!(retry_minutes(2), 60);
        assert_eq!(retry_minutes(3), 24 * 60);
        assert_eq!(retry_minutes(9), 24 * 60);
        // A zero or negative count is still a first retry, not a negative wait.
        assert_eq!(retry_minutes(0), 10);
    }

    #[test]
    fn an_attempt_is_due_only_after_its_time() {
        let future = attempt("2999-01-01T00:00:00.000Z");
        assert!(!is_due(&future, "2026-12-03T00:00:00.000Z"));

        let past = attempt("2026-12-02T00:00:00.000Z");
        assert!(is_due(&past, "2026-12-03T00:00:00.000Z"));
    }

    #[test]
    fn a_broken_due_time_does_not_block_the_body_forever() {
        let broken = attempt("yesterday");
        assert!(is_due(&broken, "2026-12-03T00:00:00.000Z"));
    }

    #[test]
    fn the_due_time_moves_forward_from_now() {
        let due = next_attempt_at(2);
        let now = feedora_shared::now_utc_iso();
        assert!(
            !is_due(&attempt(&due), &now),
            "{due} should be in the future"
        );
    }
}
