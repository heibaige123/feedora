use url::Url;

const TRACKING_PARAMS: &[&str] = &[
    "fbclid",
    "gclid",
    "igshid",
    "mc_cid",
    "mc_eid",
    "spm",
    "utm_campaign",
    "utm_content",
    "utm_medium",
    "utm_source",
    "utm_term",
    "yclid",
];

fn is_tracking(key: &str) -> bool {
    let lowered = key.to_ascii_lowercase();
    TRACKING_PARAMS.contains(&lowered.as_str()) || lowered.starts_with("utm_")
}

pub fn normalize_http_url(input: &str) -> Option<String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return None;
    }

    let mut url = Url::parse(trimmed).ok()?;
    if !matches!(url.scheme(), "http" | "https") {
        return None;
    }

    url.set_fragment(None);

    let kept: Vec<(String, String)> = url
        .query_pairs()
        .filter(|(key, _)| !is_tracking(key))
        .map(|(key, value)| (key.into_owned(), value.into_owned()))
        .collect();

    if kept.is_empty() {
        url.set_query(None);
    } else {
        let mut pairs = url.query_pairs_mut();
        pairs.clear().extend_pairs(kept);
    }

    Some(url.as_str().to_string())
}

pub fn canonical_url_hash(input: &str) -> Option<String> {
    let normalized = normalize_http_url(input)?;
    let mut url = Url::parse(&normalized).ok()?;
    let path = url.path().trim_end_matches('/').to_string();
    if path.is_empty() {
        return None;
    }
    url.set_path(&path);
    Some(super::id::sha256_hex(url.as_str()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_fragment_and_tracking_params() {
        assert_eq!(
            normalize_http_url("https://Example.com/feed.xml?utm_source=a&id=7#top").as_deref(),
            Some("https://example.com/feed.xml?id=7")
        );
    }

    #[test]
    fn keeps_meaningful_query() {
        assert_eq!(
            normalize_http_url("http://example.com/rss?tag=rust").as_deref(),
            Some("http://example.com/rss?tag=rust")
        );
    }

    #[test]
    fn rejects_non_http() {
        assert!(normalize_http_url("file:///etc/passwd").is_none());
        assert!(normalize_http_url("javascript:alert(1)").is_none());
        assert!(normalize_http_url("   ").is_none());
        assert!(normalize_http_url("not a url").is_none());
    }

    #[test]
    fn home_page_has_no_canonical_hash() {
        assert!(canonical_url_hash("https://example.com/").is_none());
        assert!(canonical_url_hash("https://example.com").is_none());
        assert!(canonical_url_hash("https://example.com/post/1/").is_some());
    }

    #[test]
    fn trailing_slash_does_not_change_hash() {
        assert_eq!(
            canonical_url_hash("https://example.com/post/1"),
            canonical_url_hash("https://example.com/post/1/")
        );
    }

    #[test]
    fn hash_is_stable_across_equivalent_forms() {
        assert_eq!(
            canonical_url_hash("https://EXAMPLE.com/post?utm_source=x"),
            canonical_url_hash("https://example.com/post")
        );
    }

    #[test]
    fn source_and_ref_stay_because_sites_use_them_as_ids() {
        assert_ne!(
            canonical_url_hash("https://example.com/post?source=mail"),
            canonical_url_hash("https://example.com/post?source=web"),
            "different source values must not collapse into one article"
        );
        assert_ne!(
            canonical_url_hash("https://example.com/post?ref=1"),
            canonical_url_hash("https://example.com/post?ref=2")
        );
    }
}
