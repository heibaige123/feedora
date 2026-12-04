use feed_rs::model::Entry;
use feedora_shared::{AppError, AppResult, excerpt, iso_from_unix_millis};
use url::Url;

use crate::repair;
use crate::shared_types::{ENTRY_KEY_PREFIX_GUID, ENTRY_KEY_PREFIX_TITLE, ENTRY_KEY_PREFIX_URL};

const TITLE_CHARS: usize = 60;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FeedKind {
    Rss,
    Atom,
    JsonFeed,
    Unknown,
}

impl FeedKind {
    pub fn as_str(self) -> &'static str {
        match self {
            FeedKind::Rss => "rss",
            FeedKind::Atom => "atom",
            FeedKind::JsonFeed => "jsonfeed",
            FeedKind::Unknown => "unknown",
        }
    }

    fn detect(body: &[u8], content_type: Option<&str>) -> Self {
        let mime = content_type.unwrap_or_default().to_ascii_lowercase();
        if mime.contains("json") {
            return FeedKind::JsonFeed;
        }
        if mime.contains("atom") {
            return FeedKind::Atom;
        }
        if mime.contains("rss") {
            return FeedKind::Rss;
        }

        let head = String::from_utf8_lossy(&body[..body.len().min(2048)]);
        let head = head.trim_start();
        if head.starts_with('{') || head.starts_with('[') {
            return FeedKind::JsonFeed;
        }
        let lowered = head.to_ascii_lowercase();
        if lowered.contains("<feed") && lowered.contains("atom") {
            return FeedKind::Atom;
        }
        if lowered.contains("<rss") || lowered.contains("<rdf:rdf") {
            return FeedKind::Rss;
        }
        FeedKind::Unknown
    }
}

#[derive(Debug, Clone)]
pub struct ParsedEntry {
    pub entry_key: String,
    pub guid: Option<String>,
    pub url: Option<String>,
    pub title: String,
    pub summary: Option<String>,
    pub author: Option<String>,
    pub published_at: Option<String>,
    pub content_html: Option<String>,
    pub image_url: Option<String>,
}

#[derive(Debug, Clone)]
pub struct ParsedFeed {
    pub title: String,
    pub site_url: Option<String>,
    pub description: Option<String>,
    pub icon_url: Option<String>,
    pub kind: FeedKind,
    pub entries: Vec<ParsedEntry>,
}

/// `base_url` is the address the document came from, used to turn the feed's
/// relative links into absolute ones — otherwise a feed that writes
/// `<link href="/atom.xml">` stores a site URL that nothing can fetch.
pub fn parse_feed(
    body: &[u8],
    content_type: Option<&str>,
    base_url: Option<&str>,
) -> AppResult<ParsedFeed> {
    let feed = parse_document(body)?;

    let kind = FeedKind::detect(body, content_type);
    let title = text_of(feed.title.as_ref())
        .filter(|title| !title.trim().is_empty())
        .unwrap_or_else(|| "Untitled feed".to_string());
    let base = base_url.and_then(|url| Url::parse(url).ok());

    Ok(ParsedFeed {
        title,
        site_url: site_link(&feed, base.as_ref()).and_then(|href| resolve(base.as_ref(), href)),
        description: text_of(feed.description.as_ref()),
        icon_url: feed
            .icon
            .as_ref()
            .and_then(|icon| resolve(base.as_ref(), &icon.uri)),
        kind,
        entries: feed.entries.iter().map(convert_entry).collect(),
    })
}

fn parse_document(body: &[u8]) -> AppResult<feed_rs::model::Feed> {
    match parse_with(body) {
        Ok(feed) => Ok(feed),
        Err(source) => {
            let Some(repaired) = repair::strip_empty_text_elements(body) else {
                tracing::warn!(error = %source, "Feed parsing failed");
                return Err(invalid_feed());
            };
            parse_with(repaired.as_slice()).map_err(|error| {
                tracing::warn!(error = %error, "Feed parsing failed after dropping empty elements");
                invalid_feed()
            })
        }
    }
}

/// The parser is built here rather than called as `parser::parse` so the id generator
/// is ours: feed-rs hands an entry without a link a random UUID, and that id becomes
/// part of the entry key (see [`crate::stable_id`]).
fn parse_with(body: &[u8]) -> Result<feed_rs::model::Feed, feed_rs::parser::ParseFeedError> {
    feed_rs::parser::Builder::new()
        .id_generator(crate::stable_id::stable_id)
        .build()
        .parse(body)
}

fn invalid_feed() -> AppError {
    AppError::parse("This URL is not a valid RSS / Atom / JSON Feed")
}

/// The page a reader should open for this feed. Atom feeds list their own
/// `self` link first often enough that "the first link" is the feed itself.
fn site_link<'a>(feed: &'a feed_rs::model::Feed, base: Option<&Url>) -> Option<&'a str> {
    let usable = |link: &&feed_rs::model::Link| {
        link.rel.as_deref() != Some("self")
            && !base.is_some_and(|base| points_at_document(base, &link.href))
    };
    feed.links
        .iter()
        .filter(usable)
        .find(|link| link.rel.as_deref() == Some("alternate"))
        .or_else(|| feed.links.iter().find(usable))
        .or_else(|| feed.links.first())
        .map(|link| link.href.as_str())
}

fn points_at_document(base: &Url, href: &str) -> bool {
    base.join(href).is_ok_and(|url| url == *base)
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

fn convert_entry(entry: &Entry) -> ParsedEntry {
    let url = entry
        .links
        .iter()
        .find(|link| link.rel.as_deref().is_none_or(|rel| rel == "alternate"))
        .map(|link| link.href.clone())
        .or_else(|| entry.links.first().map(|link| link.href.clone()));

    let title = text_of(entry.title.as_ref())
        .filter(|title| !title.trim().is_empty())
        .or_else(|| text_of(entry.summary.as_ref()).map(|text| excerpt(&text, TITLE_CHARS)))
        .unwrap_or_else(|| "Untitled article".to_string());

    let guid = Some(entry.id.clone()).filter(|id| !id.trim().is_empty());
    let published_at = entry
        .published
        .as_ref()
        .or(entry.updated.as_ref())
        .and_then(|ts| iso_from_unix_millis(ts.timestamp().as_millisecond()));

    ParsedEntry {
        entry_key: entry_key(
            guid.as_deref(),
            url.as_deref(),
            &title,
            published_at.as_deref(),
        ),
        guid,
        url,
        summary: text_of(entry.summary.as_ref()),
        author: entry.authors.first().and_then(|person| person.name.clone()),
        published_at,
        content_html: entry
            .content
            .as_ref()
            .and_then(|content| content.body.clone())
            .filter(|body| !body.trim().is_empty()),
        image_url: entry
            .links
            .iter()
            .find(|link| {
                link.rel.as_deref() == Some("enclosure")
                    && link
                        .media_type
                        .as_deref()
                        .is_some_and(|mime| mime.starts_with("image/"))
            })
            .map(|link| link.href.clone()),
        title,
    }
}

fn entry_key(
    guid: Option<&str>,
    url: Option<&str>,
    title: &str,
    published_at: Option<&str>,
) -> String {
    if let Some(guid) = guid {
        return format!("{ENTRY_KEY_PREFIX_GUID}{guid}");
    }
    if let Some(hash) = url.and_then(feedora_shared::canonical_url_hash) {
        return format!("{ENTRY_KEY_PREFIX_URL}{hash}");
    }
    let seed = format!("{title}|{}", published_at.unwrap_or_default());
    format!(
        "{ENTRY_KEY_PREFIX_TITLE}{}",
        feedora_shared::sha256_hex(&seed)
    )
}

fn text_of(text: Option<&feed_rs::model::Text>) -> Option<String> {
    text.map(|text| text.content.trim().to_string())
        .filter(|content| !content.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    const RSS: &str = r#"<?xml version="1.0"?>
<rss version="2.0"><channel>
  <title>Example feed</title>
  <link>https://example.com</link>
  <description>Description</description>
  <item>
    <title>First post</title>
    <link>https://example.com/posts/1?utm_source=rss</link>
    <guid>post-1</guid>
    <pubDate>Mon, 30 Nov 2026 12:00:00 GMT</pubDate>
    <description>Summary one</description>
  </item>
  <item>
    <link>https://example.com/posts/2</link>
  </item>
</channel></rss>"#;

    const ATOM: &str = r#"<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Atom feed</title>
  <link href="https://example.org/"/>
  <entry>
    <title>Atom article</title>
    <link href="https://example.org/a"/>
    <id>urn:uuid:1</id>
    <updated>2026-11-29T08:00:00Z</updated>
    <content type="html">&lt;p&gt;Body&lt;/p&gt;</content>
  </entry>
</feed>"#;

    const JSON_FEED: &str = r#"{
      "version": "https://jsonfeed.org/version/1.1",
      "title": "JSON feed",
      "home_page_url": "https://json.example.com",
      "items": [
        {"id": "1", "title": "JSON article", "url": "https://json.example.com/1",
         "content_html": "<p>hi</p>", "date_published": "2026-11-28T10:00:00Z"}
      ]
    }"#;

    #[test]
    fn parses_rss_with_guid_and_missing_title() {
        let feed = parse_feed(RSS.as_bytes(), Some("application/rss+xml"), None)
            .expect("RSS should parse");
        assert_eq!(feed.title, "Example feed");
        assert_eq!(feed.kind, FeedKind::Rss);
        assert_eq!(feed.entries.len(), 2);
        assert_eq!(feed.entries[0].entry_key, "g:post-1");
        let again =
            parse_feed(RSS.as_bytes(), Some("application/rss+xml"), None).expect("parse twice");
        assert!(!feed.entries[1].entry_key.is_empty());
        assert_eq!(feed.entries[1].entry_key, again.entries[1].entry_key);
    }

    #[test]
    fn atom_content_is_kept_for_sanitizing() {
        let feed = parse_feed(ATOM.as_bytes(), Some("application/atom+xml"), None)
            .expect("Atom should parse");
        assert_eq!(feed.kind, FeedKind::Atom);
        assert_eq!(feed.entries.len(), 1);
        assert!(
            feed.entries[0]
                .content_html
                .as_deref()
                .unwrap_or_default()
                .contains("<p>")
        );
    }

    #[test]
    fn parses_json_feed() {
        let feed = parse_feed(JSON_FEED.as_bytes(), Some("application/feed+json"), None)
            .expect("JSON Feed should parse");
        assert_eq!(feed.kind, FeedKind::JsonFeed);
        assert_eq!(feed.entries[0].entry_key, "g:1");
    }

    #[test]
    fn html_is_reported_as_not_a_feed() {
        let error = parse_feed(b"<html><body>404</body></html>", Some("text/html"), None)
            .expect_err("HTML is not a feed");
        assert_eq!(error.code, feedora_shared::AppErrorCode::Parse);
    }

    #[test]
    fn empty_text_elements_do_not_throw_the_feed_away() {
        let atom = r#"<feed xmlns="http://www.w3.org/2005/Atom"><title>t</title>
          <entry><title>a</title><id>1</id>
          <content type="html"></content><summary>kept</summary></entry></feed>"#;
        let feed = parse_feed(atom.as_bytes(), Some("application/atom+xml"), None)
            .expect("an empty element must not kill the feed");
        assert_eq!(feed.entries.len(), 1);
        assert_eq!(feed.entries[0].summary.as_deref(), Some("kept"));

        let rss = r#"<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
          <channel><title>t</title><item><title>ep</title>
          <itunes:summary><![CDATA[]]></itunes:summary>
          <description>Summary</description></item></channel></rss>"#;
        let feed = parse_feed(rss.as_bytes(), Some("application/rss+xml"), None)
            .expect("empty itunes:summary must not kill the feed");
        assert_eq!(feed.entries.len(), 1);
        assert_eq!(feed.entries[0].summary.as_deref(), Some("Summary"));
    }

    #[test]
    fn relative_links_are_resolved_against_the_document_url() {
        let atom = r#"<feed xmlns="http://www.w3.org/2005/Atom"><title>t</title>
          <link href="/atom.xml"/><link rel="alternate" href="/"/>
          <icon>/icon.png</icon><entry><title>a</title><id>1</id></entry></feed>"#;
        let feed = parse_feed(
            atom.as_bytes(),
            Some("application/atom+xml"),
            Some("https://blog.example.com/atom.xml"),
        )
        .expect("Atom should parse");
        assert_eq!(feed.site_url.as_deref(), Some("https://blog.example.com/"));
        assert_eq!(
            feed.icon_url.as_deref(),
            Some("https://blog.example.com/icon.png")
        );
    }

    #[test]
    fn alternate_link_wins_over_the_self_link() {
        let atom = r#"<feed xmlns="http://www.w3.org/2005/Atom"><title>t</title>
          <link rel="self" href="https://blog.example.com/atom.xml"/>
          <link rel="alternate" href="https://blog.example.com/"/></feed>"#;
        let feed = parse_feed(atom.as_bytes(), Some("application/atom+xml"), None)
            .expect("Atom should parse");
        assert_eq!(feed.site_url.as_deref(), Some("https://blog.example.com/"));
    }

    #[test]
    fn entry_key_priority() {
        assert_eq!(
            entry_key(Some("g1"), Some("https://a.com/1"), "t", None),
            "g:g1"
        );
        assert!(entry_key(None, Some("https://a.com/1"), "t", None).starts_with("u:"));
        assert!(entry_key(None, None, "t", None).starts_with("t:"));
        assert_ne!(
            entry_key(None, None, "Daily", Some("2026-11-29T00:00:00.000Z")),
            entry_key(None, None, "Daily", Some("2026-11-30T00:00:00.000Z"))
        );
    }
}
