use feedora_shared::{AppErrorCode, AppResult};
use url::{Origin, Url};

use super::{IconLookup, MAX_ICON_BYTES, MAX_PAGE_BYTES, SiteIcon, extract_icon_links};
use crate::http::{FeedClient, FetchResponse, Fetched, ICON_TIMEOUT};

pub async fn fetch_site_icon(
    client: &FeedClient,
    declared: Option<&str>,
    site_url: Option<&str>,
    feed_url: &str,
) -> IconLookup {
    let feed = absolute_url(feed_url);
    let site = site_url.and_then(absolute_url);
    let origin_base = site.as_ref().or(feed.as_ref());

    // A feed on feeds.example.com or on a newsletter host still shows the icon of
    // the site it belongs to, so the site's origin is the anchor we want.
    let Some(origin) = origin_base.map(Url::origin).filter(is_http_origin) else {
        return IconLookup::Absent;
    };
    let origin = origin.ascii_serialization();
    let root = Url::parse(&format!("{origin}/")).ok();

    let mut lookup = Lookup::new(client);

    let declared = declared.and_then(|href| resolve(origin_base, href));
    if let Some(icon) = lookup.icon_for(declared).await {
        return IconLookup::Found(icon);
    }

    if let Some(icon) = lookup.icon_at(&format!("{origin}/favicon.ico")).await {
        return IconLookup::Found(icon);
    }

    let pages = match &root {
        Some(root) => page_candidates(site.as_ref(), feed.as_ref(), root),
        None => Vec::new(),
    };
    for page in pages {
        if let Some(icon) = lookup.icon_from_page(&page).await {
            return IconLookup::Found(icon);
        }
    }

    if lookup.failed {
        IconLookup::Unavailable
    } else {
        IconLookup::Absent
    }
}

struct Lookup<'a> {
    client: &'a FeedClient,
    failed: bool,
}

impl<'a> Lookup<'a> {
    fn new(client: &'a FeedClient) -> Self {
        Self {
            client,
            failed: false,
        }
    }

    async fn icon_for(&mut self, url: Option<String>) -> Option<SiteIcon> {
        match url {
            Some(url) => self.icon_at(&url).await,
            None => None,
        }
    }

    async fn icon_at(&mut self, url: &str) -> Option<SiteIcon> {
        match try_fetch_icon(self.client, url).await {
            Attempt::Found(icon) => Some(icon),
            Attempt::Absent => None,
            Attempt::Failed => {
                self.failed = true;
                None
            }
        }
    }

    /// Walks the site page's `<link rel=icon>` candidates. A page that is not
    /// HTML (a feed URL stored as the site URL) is skipped, not retried.
    async fn icon_from_page(&mut self, page: &Url) -> Option<SiteIcon> {
        let response = match self
            .client
            .fetch_prefix(page.as_str(), MAX_PAGE_BYTES)
            .await
        {
            Ok(response) => response,
            Err(error) => {
                tracing::debug!(url = %page, code = error.code.as_str(), "failed to fetch site page");
                if matches!(error.code, AppErrorCode::Network) {
                    self.failed = true;
                }
                return None;
            }
        };
        if !looks_like_html(&response) {
            return None;
        }
        for candidate in extract_icon_links(&response.text(), &response.final_url) {
            if let Some(icon) = self.icon_at(&candidate).await {
                return Some(icon);
            }
        }
        None
    }
}

/// The page to read icons from, in order: the declared site page, then the site
/// root. The feed's own URL is skipped because its body is a feed, not a page.
fn page_candidates(site: Option<&Url>, feed: Option<&Url>, root: &Url) -> Vec<Url> {
    let mut pages: Vec<Url> = site
        .filter(|site| !feed.is_some_and(|feed| same_url(site, feed)))
        .cloned()
        .into_iter()
        .collect();
    if !pages.iter().any(|page| same_url(page, root)) {
        pages.push(root.clone());
    }
    pages
}

fn same_url(left: &Url, right: &Url) -> bool {
    left.as_str().trim_end_matches('/') == right.as_str().trim_end_matches('/')
}

fn absolute_url(input: &str) -> Option<Url> {
    let url = Url::parse(input.trim()).ok()?;
    matches!(url.scheme(), "http" | "https").then_some(url)
}

fn is_http_origin(origin: &Origin) -> bool {
    matches!(origin, Origin::Tuple(scheme, ..) if scheme == "http" || scheme == "https")
}

fn resolve(base: Option<&Url>, href: &str) -> Option<String> {
    let href = href.trim();
    if href.is_empty() {
        return None;
    }
    let url = match Url::parse(href) {
        Ok(url) => url,
        Err(_) => base?.join(href).ok()?,
    };
    matches!(url.scheme(), "http" | "https").then(|| url.to_string())
}

enum Attempt {
    Found(SiteIcon),
    Absent,
    Failed,
}

async fn try_fetch_icon(client: &FeedClient, url: &str) -> Attempt {
    let result: AppResult<Fetched> = client
        .fetch_with_limit(url, None, MAX_ICON_BYTES, Some(ICON_TIMEOUT))
        .await;
    match result {
        Ok(Fetched::Ok(response)) => match super::sniff_image_mime(&response.body) {
            Some(mime) => Attempt::Found(SiteIcon {
                bytes: response.body,
                mime,
            }),
            None => Attempt::Absent,
        },
        Ok(Fetched::NotModified) => Attempt::Absent,
        Err(error) => {
            tracing::debug!(%url, code = error.code.as_str(), "failed to fetch site icon");
            // 404s and oversized bodies are answers; a dead network is not.
            if matches!(error.code, AppErrorCode::Network) {
                Attempt::Failed
            } else {
                Attempt::Absent
            }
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

    #[test]
    fn page_candidates_skip_the_feed_url_and_dedupe_the_root() {
        let case = |site: &str, feed: &str| {
            let site = Url::parse(site).expect("site url");
            let feed = Url::parse(feed).expect("feed url");
            let root =
                Url::parse(&format!("{}/", site.origin().ascii_serialization())).expect("root url");
            page_candidates(Some(&site), Some(&feed), &root)
                .into_iter()
                .map(|page| page.to_string())
                .collect::<Vec<_>>()
        };

        assert_eq!(
            case(
                "https://blog.example.com/atom.xml",
                "https://blog.example.com/atom.xml"
            ),
            vec!["https://blog.example.com/".to_string()],
            "a site URL that is the feed must not be fetched as a page"
        );
        assert_eq!(
            case(
                "https://blog.example.com/feed/",
                "https://blog.example.com/atom.xml"
            ),
            vec![
                "https://blog.example.com/feed/".to_string(),
                "https://blog.example.com/".to_string()
            ],
            "a site subpage is tried before the root"
        );
        assert_eq!(
            case("https://example.com/blog", "https://feeds.example.net/rss"),
            vec![
                "https://example.com/blog".to_string(),
                "https://example.com/".to_string()
            ],
            "the site page comes first, its root second"
        );
    }

    #[test]
    fn resolves_declared_icons_and_drops_foreign_schemes() {
        let base = Url::parse("https://example.com/blog/").expect("base url");
        assert_eq!(
            resolve(Some(&base), "/icon.png").as_deref(),
            Some("https://example.com/icon.png")
        );
        assert_eq!(
            resolve(Some(&base), "https://cdn.example.net/i.png").as_deref(),
            Some("https://cdn.example.net/i.png")
        );
        assert_eq!(resolve(Some(&base), "data:image/png;base64,AA"), None);
        assert_eq!(resolve(Some(&base), "   "), None);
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
