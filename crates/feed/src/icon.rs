use feedora_shared::AppResult;
use scraper::{Html, Selector};
use url::{Origin, Url};

use crate::http::{FeedClient, FetchResponse, Fetched};

const MAX_PAGE_BYTES: usize = 512 * 1024;
const MAX_ICON_BYTES: usize = 256 * 1024;
const MAX_LINK_CANDIDATES: usize = 4;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SiteIcon {
    pub bytes: Vec<u8>,
    pub mime: &'static str,
}

pub fn sniff_image_mime(bytes: &[u8]) -> Option<&'static str> {
    let starts = |signature: &[u8]| bytes.starts_with(signature);

    if starts(b"\x89PNG\r\n\x1a\n") {
        return Some("image/png");
    }
    if starts(b"\x00\x00\x01\x00") {
        return Some("image/x-icon");
    }
    if starts(b"GIF87a") || starts(b"GIF89a") {
        return Some("image/gif");
    }
    if starts(b"\xff\xd8\xff") {
        return Some("image/jpeg");
    }
    if starts(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        return Some("image/webp");
    }
    if starts(b"BM") {
        return Some("image/bmp");
    }
    None
}

pub fn extract_icon_links(html: &str, base: &str) -> Vec<String> {
    let Ok(base) = Url::parse(base) else {
        return Vec::new();
    };
    #[expect(clippy::expect_used, reason = "the selector is a literal CSS string")]
    let selector = Selector::parse("link").expect("static selector is always valid");

    let mut regular: Vec<String> = Vec::new();
    let mut touch: Vec<String> = Vec::new();

    for element in Html::parse_document(html).select(&selector) {
        let value = element.value();
        let rels: Vec<&str> = value
            .attr("rel")
            .unwrap_or_default()
            .split_whitespace()
            .collect();
        let has_icon = rels.iter().any(|part| {
            part.eq_ignore_ascii_case("icon")
                || part.to_ascii_lowercase().starts_with("apple-touch-icon")
        });
        if !has_icon {
            continue;
        }
        let is_touch = rels
            .iter()
            .any(|part| part.to_ascii_lowercase().starts_with("apple-touch-icon"));

        if value
            .attr("type")
            .is_some_and(|kind| kind.to_ascii_lowercase().contains("svg"))
        {
            continue;
        }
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

        let url = url.to_string();
        let bucket = if is_touch { &mut touch } else { &mut regular };
        if !bucket.contains(&url) {
            bucket.push(url);
        }
    }

    regular.extend(touch);
    regular.truncate(MAX_LINK_CANDIDATES);
    regular
}

pub async fn fetch_site_icon(
    client: &FeedClient,
    declared: Option<&str>,
    site_url: Option<&str>,
    feed_url: &str,
) -> Option<SiteIcon> {
    let base = site_url.unwrap_or(feed_url);
    let origin = Url::parse(base).ok()?.origin();
    let Origin::Tuple(..) = origin else {
        return None;
    };

    let favicon = format!("{}/favicon.ico", origin.ascii_serialization());
    for candidate in [declared, Some(favicon.as_str())].into_iter().flatten() {
        if let Some(icon) = try_fetch_icon(client, candidate).await {
            return Some(icon);
        }
    }

    let Ok(page) = client.fetch_prefix(base, MAX_PAGE_BYTES).await else {
        return None;
    };
    if !looks_like_html(&page) {
        return None;
    }
    for candidate in extract_icon_links(&page.text(), &page.final_url) {
        if let Some(icon) = try_fetch_icon(client, &candidate).await {
            return Some(icon);
        }
    }
    None
}

async fn try_fetch_icon(client: &FeedClient, url: &str) -> Option<SiteIcon> {
    let result: AppResult<Fetched> = client.fetch_with_limit(url, None, MAX_ICON_BYTES).await;
    match result {
        Ok(Fetched::Ok(response)) => sniff_image_mime(&response.body).map(|mime| SiteIcon {
            bytes: response.body,
            mime,
        }),
        Ok(Fetched::NotModified) => None,
        Err(error) => {
            tracing::debug!(%url, code = error.code.as_str(), "failed to fetch site icon");
            None
        }
    }
}

fn looks_like_html(response: &FetchResponse) -> bool {
    if let Some(content_type) = response.content_type.as_deref() {
        return content_type.to_ascii_lowercase().contains("html");
    }
    let head = &response.body[..response.body.len().min(256)];
    let text = String::from_utf8_lossy(head).to_ascii_lowercase();
    text.contains("<!doctype html") || text.contains("<html")
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: &str = r#"<!doctype html><html><head>
      <link rel="stylesheet" href="/app.css">
      <link rel="icon" type="image/svg+xml" href="/logo.svg">
      <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
      <link rel="shortcut icon" href="/static/favicon-32.png">
      <link rel="icon" href="https://cdn.example.net/icon.png">
      <link rel="icon" href="/static/favicon-32.png">
    </head><body>hi</body></html>"#;

    #[test]
    fn sniffs_supported_formats() {
        assert_eq!(
            sniff_image_mime(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR"),
            Some("image/png")
        );
        assert_eq!(
            sniff_image_mime(b"\x00\x00\x01\x00\x01\x00"),
            Some("image/x-icon")
        );
        assert_eq!(sniff_image_mime(b"GIF89a\x01\x00"), Some("image/gif"));
        assert_eq!(sniff_image_mime(b"\xff\xd8\xff\xe0"), Some("image/jpeg"));
        assert_eq!(
            sniff_image_mime(b"RIFF\x24\x00\x00\x00WEBPVP8 "),
            Some("image/webp")
        );
        assert_eq!(sniff_image_mime(b"BM\x36\x00"), Some("image/bmp"));
    }

    #[test]
    fn rejects_svg_and_garbage() {
        assert_eq!(
            sniff_image_mime(b"<svg xmlns=\"http://www.w3.org/2000/svg\"/>"),
            None
        );
        assert_eq!(sniff_image_mime(b"<!doctype html><html></html>"), None);
        assert_eq!(sniff_image_mime(b""), None);
        assert_eq!(sniff_image_mime(b"RIFF\x24\x00\x00\x00WAVE"), None);
    }

    #[test]
    fn extracts_icons_with_apple_touch_last() {
        let found = extract_icon_links(PAGE, "https://example.com/blog/post");
        assert_eq!(
            found,
            vec![
                "https://example.com/static/favicon-32.png".to_string(),
                "https://cdn.example.net/icon.png".to_string(),
                "https://example.com/apple-touch-icon.png".to_string(),
            ],
            "{found:?}"
        );
        assert!(
            !found.iter().any(|url| url.ends_with("logo.svg")),
            "candidates declared as svg should be skipped"
        );
    }

    #[test]
    fn tolerates_broken_html_and_foreign_schemes() {
        assert!(extract_icon_links("<link rel=\"icon\"", "https://e.com").is_empty());
        assert!(extract_icon_links("", "https://e.com").is_empty());
        let html = r#"<link rel=icon href="data:image/png;base64,AAA">
                      <link rel=icon href="javascript:alert(1)">
                      <link rel=icon href=/real.png>"#;
        assert_eq!(
            extract_icon_links(html, "https://e.com/x"),
            vec!["https://e.com/real.png".to_string()]
        );
    }

    #[test]
    fn ignores_links_inside_comments() {
        let html = r#"<!-- <link rel="icon" href="/fake.png"> -->
                      <link rel="icon" href="/real.png">"#;
        assert_eq!(
            extract_icon_links(html, "https://e.com"),
            vec!["https://e.com/real.png".to_string()]
        );
    }

    #[test]
    fn caps_candidate_count() {
        let mut html = String::new();
        for index in 0..10 {
            html.push_str(&format!("<link rel=\"icon\" href=\"/{index}.png\">"));
        }
        assert_eq!(
            extract_icon_links(&html, "https://e.com").len(),
            MAX_LINK_CANDIDATES
        );
    }

    #[test]
    fn detects_html_by_content_type_or_body() {
        let response = |content_type: Option<&str>, body: &[u8]| FetchResponse {
            final_url: "https://e.com".to_string(),
            status: 200,
            body: body.to_vec(),
            content_type: content_type.map(str::to_owned),
            etag: None,
            last_modified: None,
        };
        assert!(looks_like_html(&response(
            Some("text/html; charset=utf-8"),
            b""
        )));
        assert!(looks_like_html(&response(None, b"<!DOCTYPE html><html>")));
        assert!(!looks_like_html(&response(
            None,
            b"<?xml version=\"1.0\"?><feed>"
        )));
        assert!(!looks_like_html(&response(
            Some("application/atom+xml"),
            b"<feed>"
        )));
    }
}
