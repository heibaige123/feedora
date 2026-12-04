//! When a full refresh may run, and who gets to run it.
//!
//! Two rules live here because they are the same question asked twice: a feed that
//! just failed must be left alone for its backoff, and a library that is already
//! being walked must not be walked again by whatever asked second.

use std::sync::atomic::{AtomicBool, Ordering};

/// One full refresh at a time.
///
/// Three entry points ask for the same walk over every feed: the scheduled pass in
/// the window, the tray's "Refresh All", and an agent. Without this guard the second
/// caller fetches every feed again while the first run is still working, which doubles
/// the load on the sites and turns one failure into a recorded error state that the
/// success right next to it never overwrote.
pub struct RefreshGuard<'a>(&'a AtomicBool);

impl<'a> RefreshGuard<'a> {
    pub fn try_acquire(flag: &'a AtomicBool) -> Option<Self> {
        flag.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .ok()
            .map(|_| Self(flag))
    }
}

impl Drop for RefreshGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

/// A bulk refresh honours the error backoff; refreshing one feed by hand does not,
/// because that click is exactly the user asking to retry now.
pub fn is_backing_off(last_status: Option<&str>, next_fetch_at: Option<&str>, now: &str) -> bool {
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

    #[test]
    fn the_guard_holds_until_it_is_dropped() {
        let flag = AtomicBool::new(false);
        let first = RefreshGuard::try_acquire(&flag).expect("the first caller wins");
        assert!(RefreshGuard::try_acquire(&flag).is_none());
        drop(first);
        assert!(RefreshGuard::try_acquire(&flag).is_some());
    }
}
