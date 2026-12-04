use std::collections::HashMap;
use std::io;
use std::io::Write;

use feedora_db::repo::{self, NewFeed};
use feedora_shared::{AppError, AppResult, new_id, normalize_http_url, now_utc_iso};
use quick_xml::events::{BytesDecl, BytesText, Event};
use quick_xml::{Reader, Writer};

use crate::Core;
use crate::types::{ImportSummary, TagRef};

/// The namespace our own `feedora:tags` attribute lives in: an OPML reader that
/// does not know it ignores the attribute instead of refusing the file.
const TAG_NS: &str = "https://feedora.app/ns/opml";

impl Core {
    /// Writes the export to a path the reader picked in the platform save dialog.
    /// Atomic, so a failed write cannot leave a truncated `.opml` that the next
    /// import would refuse.
    pub fn export_opml_to(&self, path: &str) -> AppResult<()> {
        let target = std::path::Path::new(path);
        // The dialog always returns an absolute path; anything else is a renderer
        // bug, not a folder to create a file in.
        if !target.is_absolute() {
            return Err(AppError::invalid_input("Choose a folder to export into"));
        }
        let xml = self.export_opml()?;
        let mut file = atomic_write_file::AtomicWriteFile::open(target)
            .map_err(|source| AppError::io("Could not create the OPML file").with_source(source))?;
        file.write_all(xml.as_bytes())
            .map_err(|source| AppError::io("Could not write the OPML file").with_source(source))?;
        file.commit()
            .map_err(|source| AppError::io("Could not write the OPML file").with_source(source))
    }

    pub fn export_opml(&self) -> AppResult<String> {
        let (categories, feeds) = self
            .db
            .with_conn(|conn| Ok((repo::categories::list(conn)?, repo::feeds::list(conn)?)))?;
        let tags: HashMap<String, Vec<TagRef>> = feeds
            .iter()
            .map(|feed| Ok((feed.id.clone(), self.feed_tags(&feed.id)?)))
            .collect::<AppResult<_>>()?;

        // The writer owns escaping and quoting, so a title with `&` or a URL with
        // `"` cannot produce a file that no reader will open.
        let mut writer = Writer::new_with_indent(Vec::new(), b' ', 2);
        writer
            .write_event(Event::Decl(BytesDecl::new("1.0", Some("UTF-8"), None)))
            .map_err(write_error)?;
        writer
            .create_element("opml")
            .with_attribute(("version", "2.0"))
            .with_attribute(("xmlns:feedora", TAG_NS))
            .write_inner_content(|writer| write_document(writer, &categories, &feeds, &tags))
            .map_err(write_error)?;

        String::from_utf8(writer.into_inner()).map_err(|source| {
            AppError::internal("The OPML export is not valid UTF-8").with_source(source)
        })
    }

    pub fn import_opml(&self, xml: &str) -> AppResult<ImportSummary> {
        let entries = parse_opml(xml)?;
        if entries.is_empty() {
            return Err(AppError::invalid_input(
                "This OPML file has no subscriptions to import",
            ));
        }

        let now = now_utc_iso();
        let existing: HashMap<String, ()> = self
            .db
            .with_conn(repo::feeds::list)?
            .into_iter()
            .map(|feed| (feed.url_normalized, ()))
            .collect();

        let groups_created = self.import_groups(&entries, &now)?;
        let (imported, skipped) = self.import_entries(&entries, &existing, &now);

        Ok(ImportSummary {
            imported,
            skipped,
            groups_created,
        })
    }

    fn import_groups(&self, entries: &[ParsedOutline], now: &str) -> AppResult<i32> {
        let mut created = 0i32;
        for group in entries.iter().filter_map(|entry| entry.group.clone()) {
            if group.is_empty() {
                continue;
            }
            let inserted = self.db.with_conn(|conn| {
                if repo::categories::find_by_name(conn, &group)?.is_some() {
                    return Ok(false);
                }
                repo::categories::insert(conn, &new_id(), &group, now)?;
                Ok(true)
            })?;
            if inserted {
                created += 1;
            }
        }
        Ok(created)
    }

    fn import_entries(
        &self,
        entries: &[ParsedOutline],
        existing: &HashMap<String, ()>,
        now: &str,
    ) -> (i32, i32) {
        let mut imported = 0i32;
        let mut skipped = 0i32;
        let mut seen: Vec<String> = Vec::new();

        for entry in entries {
            let Some(normalized) = normalize_http_url(&entry.url) else {
                skipped += 1;
                continue;
            };
            if existing.contains_key(&normalized) || seen.contains(&normalized) {
                skipped += 1;
                continue;
            }
            seen.push(normalized.clone());

            let feed_id = new_id();
            let inserted = self.db.with_conn(|conn| {
                repo::feeds::insert(
                    conn,
                    &NewFeed {
                        id: feed_id.clone(),
                        url: entry.url.clone(),
                        url_normalized: normalized.clone(),
                        site_url: None,
                        title: entry.title.clone(),
                        description: None,
                        icon_url: None,
                        feed_type: "unknown".to_string(),
                        created_at: now.to_string(),
                    },
                )?;
                if let Some(group) = entry.group.as_deref().filter(|name| !name.is_empty())
                    && let Some(category) = repo::categories::find_by_name(conn, group)?
                {
                    repo::categories::set_feed_category(conn, &feed_id, Some(&category.id), now)?;
                }
                Ok(())
            });

            match inserted {
                Ok(()) => imported += 1,
                Err(_) => skipped += 1,
            }
        }

        (imported, skipped)
    }
}

/// Head, body, groups and ungrouped feeds. Split out of `export_opml` only to keep
/// each function inside the house line limit.
fn write_document(
    writer: &mut Writer<Vec<u8>>,
    categories: &[repo::CategoryRow],
    feeds: &[repo::FeedRow],
    tags: &HashMap<String, Vec<TagRef>>,
) -> io::Result<()> {
    writer
        .create_element("head")
        .write_inner_content(|writer| {
            writer
                .create_element("title")
                .write_text_content(BytesText::new("Feedora subscriptions"))?;
            writer
                .create_element("dateCreated")
                .write_text_content(BytesText::new(&now_utc_iso()))?;
            Ok(())
        })?;

    writer
        .create_element("body")
        .write_inner_content(|writer| {
            for category in categories {
                writer
                    .create_element("outline")
                    .with_attribute(("text", category.name.as_str()))
                    .write_inner_content(|writer| {
                        for feed in feeds
                            .iter()
                            .filter(|feed| feed.category_id.as_deref() == Some(&category.id))
                        {
                            write_feed(writer, feed, tag_slice(tags, feed))?;
                        }
                        Ok(())
                    })?;
            }
            for feed in feeds.iter().filter(|feed| feed.category_id.is_none()) {
                write_feed(writer, feed, tag_slice(tags, feed))?;
            }
            Ok(())
        })?;
    Ok(())
}

fn tag_slice<'a>(tags: &'a HashMap<String, Vec<TagRef>>, feed: &repo::FeedRow) -> &'a [TagRef] {
    tags.get(&feed.id).map_or(&[], Vec::as_slice)
}

/// One subscription outline. The tag list rides along as a namespaced attribute;
/// the importer ignores it today, other OPML tools simply skip it.
fn write_feed(
    writer: &mut Writer<Vec<u8>>,
    feed: &repo::FeedRow,
    tags: &[TagRef],
) -> io::Result<()> {
    let joined = tags
        .iter()
        .map(|tag| tag.name.as_str())
        .collect::<Vec<_>>()
        .join(",");

    let mut element = writer
        .create_element("outline")
        .with_attribute(("type", "rss"))
        .with_attribute(("text", feed.title.as_str()))
        .with_attribute(("title", feed.title.as_str()))
        .with_attribute(("xmlUrl", feed.url_normalized.as_str()));
    if let Some(site_url) = feed.site_url.as_deref() {
        element = element.with_attribute(("htmlUrl", site_url));
    }
    if !joined.is_empty() {
        element = element.with_attribute(("feedora:tags", joined.as_str()));
    }
    element.write_empty().map(|_| ())
}

fn write_error(source: io::Error) -> AppError {
    AppError::internal("Could not write the OPML export").with_source(source)
}

struct ParsedOutline {
    url: String,
    title: String,
    group: Option<String>,
}

/// Some exporters (MrRSS, older Reader clients) write `xmlUrl=""` on category outlines, so the
/// key alone does not make an outline a feed — an empty value still means group.
fn has_feed_url(attributes: &HashMap<String, String>) -> bool {
    attributes
        .get("xmlUrl")
        .is_some_and(|url| !url.trim().is_empty())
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
    })
}

fn parse_opml(xml: &str) -> AppResult<Vec<ParsedOutline>> {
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
                } else if group_depth.is_none() {
                    let label = attributes
                        .get("title")
                        .or_else(|| attributes.get("text"))
                        .cloned()
                        .unwrap_or_default();
                    let label = label.trim().to_string();
                    if !label.is_empty() {
                        current_group = Some(label);
                        group_depth = Some(depth);
                    }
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
}
