//! Reading an OPML file.
//!
//! Split from the export because the two halves share nothing but the file format:
//! one walks `quick_xml` events, the other drives the writer. Everything here is
//! untrusted input (another reader's export), so an outline is only a feed when it
//! carries a non-empty `xmlUrl`, and anything unexpected is dropped instead of
//! failing the file.

use std::collections::HashMap;

use feedora_shared::{AppError, AppResult};
use quick_xml::Reader;
use quick_xml::events::Event;

use super::TAG_ATTRIBUTE;

pub(super) struct ParsedOutline {
    pub url: String,
    pub title: String,
    pub group: Option<String>,
    /// Our own export writes them as `feedora:tags`; a plain OPML has none.
    pub tags: Vec<String>,
}

/// Some exporters (MrRSS, older Reader clients) write `xmlUrl=""` on category outlines, so the
/// key alone does not make an outline a feed — an empty value still means group.
fn has_feed_url(attributes: &HashMap<String, String>) -> bool {
    attributes
        .get("xmlUrl")
        .is_some_and(|url| !url.trim().is_empty())
}

/// The label of a group outline, or `None` when it has no readable text (an
/// `<outline>` with nothing on it is not a group the reader could name).
fn group_label(attributes: &HashMap<String, String>) -> Option<String> {
    let label = attributes
        .get("title")
        .or_else(|| attributes.get("text"))
        .cloned()
        .unwrap_or_default();
    let label = label.trim().to_string();
    (!label.is_empty()).then_some(label)
}

fn tags_of(attributes: &HashMap<String, String>) -> Vec<String> {
    let Some(value) = attributes.get(TAG_ATTRIBUTE) else {
        return Vec::new();
    };
    value
        .split(',')
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map(str::to_string)
        .collect()
}

fn outline_entry(
    attributes: &HashMap<String, String>,
    group: Option<String>,
) -> Option<ParsedOutline> {
    let url = attributes.get("xmlUrl")?;
    if url.trim().is_empty() {
        return None;
    }
    let title = attributes
        .get("title")
        .or_else(|| attributes.get("text"))
        .cloned()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| url.clone());
    Some(ParsedOutline {
        url: url.trim().to_string(),
        title,
        group,
        tags: tags_of(attributes),
    })
}

pub(super) fn parse_opml(xml: &str) -> AppResult<Vec<ParsedOutline>> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(true);

    let mut entries = Vec::new();
    let mut current_group: Option<String> = None;
    let mut depth = 0usize;
    let mut group_depth: Option<usize> = None;

    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) => {
                if element.name().as_ref() != "outline" {
                    continue;
                }
                depth += 1;
                let attributes = read_attributes(&element);
                if has_feed_url(&attributes) {
                    if let Some(entry) = outline_entry(&attributes, current_group.clone()) {
                        entries.push(entry);
                    }
                } else if group_depth.is_none()
                    && let Some(label) = group_label(&attributes)
                {
                    current_group = Some(label);
                    group_depth = Some(depth);
                }
            }
            Ok(Event::Empty(element)) => {
                if element.name().as_ref() != "outline" {
                    continue;
                }
                let attributes = read_attributes(&element);
                if has_feed_url(&attributes)
                    && let Some(entry) = outline_entry(&attributes, current_group.clone())
                {
                    entries.push(entry);
                }
            }
            Ok(Event::End(element)) => {
                if element.name().as_ref() == "outline" {
                    if group_depth == Some(depth) {
                        current_group = None;
                        group_depth = None;
                    }
                    depth = depth.saturating_sub(1);
                }
            }
            Ok(Event::Eof) => break,
            Err(error) => {
                return Err(AppError::parse("This file is not valid OPML").with_source(error));
            }
            _ => {}
        }
    }

    Ok(entries)
}

fn read_attributes(element: &quick_xml::events::BytesStart<'_>) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for attribute in element.attributes().flatten() {
        let key = attribute.key.as_ref().to_string();
        let raw = attribute.value.to_string();
        let value = quick_xml::escape::unescape(&raw)
            .map(|value| value.to_string())
            .unwrap_or(raw);
        map.insert(key, value);
    }
    map
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_groups_and_flat_feeds() {
        let xml = r#"<?xml version="1.0"?>
<opml version="2.0"><body>
  <outline text="Tech">
    <outline type="rss" text="Source One" xmlUrl="https://a.example/rss"/>
  </outline>
  <outline type="rss" title="Source Two" xmlUrl="https://b.example/feed"/>
</body></opml>"#;
        let entries = parse_opml(xml).expect("parse");
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].group.as_deref(), Some("Tech"));
        assert_eq!(entries[0].title, "Source One");
        assert_eq!(entries[1].group, None);
        assert_eq!(entries[1].title, "Source Two");
    }

    #[test]
    fn treats_empty_xml_url_as_group() {
        let xml = r#"<opml version="1.0"><body>
  <outline text="Tech" type="rss" xmlUrl="" htmlUrl="">
    <outline text="Source One" type="rss" xmlUrl="https://a.example/rss"></outline>
  </outline>
  <outline text="Flat" type="rss" xmlUrl="https://b.example/feed"></outline>
</body></opml>"#;
        let entries = parse_opml(xml).expect("parse");
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].group.as_deref(), Some("Tech"));
        assert_eq!(entries[1].group, None);
    }

    #[test]
    fn ignores_outlines_without_xml_url() {
        let xml = r#"<opml><body><outline text="group only"/></body></opml>"#;
        assert!(parse_opml(xml).expect("parse").is_empty());
    }

    #[test]
    fn reads_our_own_tag_attribute() {
        let xml = r#"<opml xmlns:feedora="https://feedora.app/ns/opml"><body>
  <outline type="rss" text="A" xmlUrl="https://a.example/rss" feedora:tags=" rust , reading ,"/>
  <outline type="rss" text="B" xmlUrl="https://b.example/rss"/>
</body></opml>"#;
        let entries = parse_opml(xml).expect("parse");
        assert_eq!(entries[0].tags, vec!["rust", "reading"]);
        assert!(entries[1].tags.is_empty(), "a plain OPML carries no tags");
    }
}
