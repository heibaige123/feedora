use time::OffsetDateTime;
use time::format_description::BorrowedFormatItem;
use time::macros::format_description;

const ISO_MILLIS: &[BorrowedFormatItem<'static>] =
    format_description!("[year]-[month]-[day]T[hour]:[minute]:[second].[subsecond digits:3]Z");

pub fn now_utc_iso() -> String {
    format_iso(OffsetDateTime::now_utc())
}

pub fn format_iso(ts: OffsetDateTime) -> String {
    ts.format(ISO_MILLIS).unwrap_or_default()
}

pub fn iso_from_unix_millis(millis: i64) -> Option<String> {
    OffsetDateTime::from_unix_timestamp_nanos(i128::from(millis) * 1_000_000)
        .ok()
        .map(format_iso)
}

pub fn iso_after_minutes(minutes: i64) -> String {
    let delta = time::Duration::minutes(minutes);
    format_iso(OffsetDateTime::now_utc() + delta)
}

pub fn parse_iso(input: &str) -> Option<OffsetDateTime> {
    OffsetDateTime::parse(input, &time::format_description::well_known::Rfc3339).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn now_is_millis_precision_utc() {
        let now = now_utc_iso();
        assert_eq!(now.len(), 24, "expected 24 characters, got {now}");
        assert!(now.ends_with('Z'));
        assert!(parse_iso(&now).is_some());
    }

    #[test]
    fn converts_unix_millis_to_our_format() {
        assert_eq!(
            iso_from_unix_millis(1_796_040_000_000).as_deref(),
            Some("2026-11-30T12:00:00.000Z")
        );
        assert!(iso_from_unix_millis(i64::MAX).is_none());
    }

    #[test]
    fn backoff_time_is_in_the_future() {
        let later = iso_after_minutes(15);
        assert!(parse_iso(&later) > parse_iso(&now_utc_iso()));
    }

    #[test]
    fn garbage_does_not_panic() {
        assert!(parse_iso("not a date").is_none());
        assert!(parse_iso("").is_none());
    }
}
