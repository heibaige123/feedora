use feedora_shared::AppError;
use scraper::{Html, Selector};
use url::Url;

use crate::parse::FeedKind;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiscoveredFeed {
    pub title: String,
    pub url: String,
    pub kind: FeedKind,
}

const FEED_MIMES: &[(&str, FeedKind)] = &[
    ("application/rss+xml", FeedKind::Rss),
    ("application/atom+xml", FeedKind::Atom),
    ("application/feed+json", FeedKind::JsonFeed),
    ("application/json", FeedKind::JsonFeed),
    ("text/xml", FeedKind::Rss),
];

const COMMON_PATHS: &[&str] = &[
    "/feed",
    "/rss",
    "/rss.xml",
    "/atom.xml",
    "/feed.xml",
    "/index.xml",
];

pub fn extract_feed_links(html: &str, base: &str) -> Vec<DiscoveredFeed> {
    let Ok(base) = Url::parse(base) else {
        return Vec::new();
    };
    #[expect(clippy::expect_used, reason = "the selector is a literal CSS string")]
    let selector = Selector::parse("link").expect("static selector is always valid");

    let mut found: Vec<DiscoveredFeed> = Vec::new();
    for element in Html::parse_document(html).select(&selector) {
        let value = element.value();
        let is_alternate = value
            .attr("rel")
            .unwrap_or_default()
            .split_whitespace()
            .any(|part| part.eq_ignore_ascii_case("alternate"));
        if !is_alternate {
            continue;
        }

        let Some(kind) = value.attr("type").and_then(kind_for_mime) else {
            continue;
        };
        let Some(href) = value
            .attr("href")
            .map(str::trim)
            .filter(|href| !href.is_empty())
        else {
            continue;
        };
        let Ok(url) = base.join(href) else {
            continue;
        };
        if !matches!(url.scheme(), "http" | "https") {
            continue;
        }

        let title = value
            .attr("title")
            .map(str::trim)
            .filter(|title| !title.is_empty())
            .map_or_else(|| default_title(kind), str::to_owned);
        push_unique(
            &mut found,
            DiscoveredFeed {
                title,
                url: url.to_string(),
                kind,
            },
        );
    }

    found
}

pub fn probe_candidates(base: &str) -> Vec<String> {
    let Ok(base) = Url::parse(base) else {
        return Vec::new();
    };
    let origin = base.origin().ascii_serialization();
    COMMON_PATHS
        .iter()
        .map(|path| format!("{origin}{path}"))
        .collect()
}

pub fn kind_for_mime(mime: &str) -> Option<FeedKind> {
    let lowered = mime
        .split(';')
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();
    FEED_MIMES
        .iter()
        .find(|(known, _)| *known == lowered)
        .map(|(_, kind)| *kind)
}

fn default_title(kind: FeedKind) -> String {
    match kind {
        FeedKind::Rss => "RSS feed".to_string(),
        FeedKind::Atom => "Atom feed".to_string(),
        FeedKind::JsonFeed => "JSON Feed".to_string(),
        FeedKind::Unknown => "Feed".to_string(),
    }
}

fn push_unique(found: &mut Vec<DiscoveredFeed>, candidate: DiscoveredFeed) {
    if found.iter().any(|existing| existing.url == candidate.url) {
        return;
    }
    found.push(candidate);
}

pub fn no_candidates(base: &str) -> AppError {
    AppError::parse(format!("No feed URL found at {base}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: &str = r#"<!doctype html><html><head>
      <title>Blog</title>
      <link rel="alternate" type="application/rss+xml" title="RSS" href="/feed.xml">
      <link rel='Alternate' type='application/atom+xml' title='Atom feed' href='https://example.com/atom'>
      <link rel="alternate" type="text/html" href="/amp">
      <link rel="stylesheet" href="/app.css">
    </head><body>hi</body></html>"#;

    #[test]
    fn finds_alternate_feed_links_only() {
        let found = extract_feed_links(PAGE, "https://example.com/blog");
        assert_eq!(found.len(), 2, "{found:?}");
        assert_eq!(found[0].url, "https://example.com/feed.xml");
        assert_eq!(found[0].kind, FeedKind::Rss);
        assert_eq!(found[0].title, "RSS");
        assert_eq!(found[1].kind, FeedKind::Atom);
    }

    #[test]
    fn dedupes_and_skips_unsupported_mimes() {
        let html = r#"<link rel="alternate" type="application/rss+xml" href="/a">
                      <link rel="alternate" type="application/rss+xml" href="/a">"#;
        assert_eq!(extract_feed_links(html, "https://e.com").len(), 1);
    }

    #[test]
    fn relative_href_is_joined_against_page() {
        let found = extract_feed_links(
            r#"<link rel="alternate" type="application/feed+json" href="../feed.json">"#,
            "https://e.com/blog/post/1",
        );
        assert_eq!(found[0].url, "https://e.com/blog/feed.json");
        assert_eq!(found[0].kind, FeedKind::JsonFeed);
    }

    #[test]
    fn tolerates_broken_html() {
        assert!(extract_feed_links("<link rel=\"alternate\"", "https://e.com").is_empty());
        assert!(extract_feed_links("", "https://e.com").is_empty());
        assert!(
            extract_feed_links(
                "<link rel=alternate type=application/rss+xml href=/rss>",
                "https://e.com"
            )
            .len()
                == 1
        );
    }

    #[test]
    fn ignores_links_inside_comments() {
        let html = r#"<!-- <link rel="alternate" type="application/rss+xml" href="/fake"> -->
                      <link rel="alternate" type="application/rss+xml" href="/real">"#;
        let found = extract_feed_links(html, "https://e.com");
        assert_eq!(found.len(), 1, "{found:?}");
        assert_eq!(found[0].url, "https://e.com/real");
    }

    #[test]
    fn probe_uses_origin_not_path() {
        let candidates = probe_candidates("https://e.com:8443/blog/post?x=1");
        assert!(
            candidates
                .iter()
                .all(|url| url.starts_with("https://e.com:8443/"))
        );
        assert!(candidates.contains(&"https://e.com:8443/feed".to_string()));
    }

    #[test]
    fn probe_keeps_ipv6_brackets() {
        let candidates = probe_candidates("http://[::1]:8443/blog");
        assert!(
            candidates
                .iter()
                .all(|url| url.starts_with("http://[::1]:8443/")),
            "{candidates:?}"
        );
    }
}
