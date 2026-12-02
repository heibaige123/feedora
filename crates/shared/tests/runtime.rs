#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use feedora_shared::{AppErrorCode, canonical_url_hash, new_id, normalize_http_url, now_utc_iso};

#[test]
fn normalized_urls_are_idempotent() {
    let inputs = [
        "https://example.com/a?utm_source=x&b=2#frag",
        "HTTP://Example.COM:80/a?b=2",
        "https://example.com:443/a?b=2",
    ];
    for input in inputs {
        let once = normalize_http_url(input).expect("should normalize");
        let twice = normalize_http_url(&once).expect("normalized output should normalize again");
        assert_eq!(once, twice, "normalization is not idempotent: {input}");
    }
}

#[test]
fn canonical_hash_is_hex_sha256() {
    let hash = canonical_url_hash("https://example.com/p/1").expect("should hash");
    assert_eq!(hash.len(), 64);
    assert!(hash.chars().all(|c| c.is_ascii_hexdigit()));
}

#[test]
fn time_is_lexicographically_sortable() {
    let a = now_utc_iso();
    std::thread::sleep(std::time::Duration::from_millis(3));
    let b = now_utc_iso();
    assert!(a < b, "ISO strings must sort lexicographically: {a} < {b}");
}

#[test]
fn ids_do_not_collide_in_bulk() {
    let mut ids = std::collections::HashSet::new();
    for _ in 0..10_000 {
        assert!(ids.insert(new_id()), "duplicate ID");
    }
}

#[test]
fn error_codes_serialize_snake_case() {
    let err = feedora_shared::AppError::new(AppErrorCode::Conflict, "Version conflict");
    let json = serde_json::to_string(&err).expect("serialize");
    assert!(json.contains(r#""code":"conflict""#));
}
