use std::collections::{HashMap, HashSet};
use std::io;
use std::io::Write;

use feedora_db::repo::{self, NewFeed};
use feedora_shared::{AppError, AppResult, new_id, normalize_http_url, now_utc_iso};
use quick_xml::Writer;
use quick_xml::events::{BytesDecl, BytesText, Event};

use crate::Core;
use crate::types::{ImportSummary, TagRef};

mod parse;

use parse::{ParsedOutline, parse_opml};

/// The namespace our own `feedora:tags` attribute lives in: an OPML reader that
/// does not know it ignores the attribute instead of refusing the file.
const TAG_NS: &str = "https://feedora.app/ns/opml";
/// The attribute that carries a feed's tags through a round trip. Written by the
/// export, read by the import, ignored by every other reader.
const TAG_ATTRIBUTE: &str = "feedora:tags";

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
        let mut seen: HashSet<String> = HashSet::new();

        for entry in entries {
            let Some(normalized) = normalize_http_url(&entry.url) else {
                skipped += 1;
                continue;
            };
            if existing.contains_key(&normalized) || !seen.insert(normalized.clone()) {
                skipped += 1;
                continue;
            }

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
                Ok(()) => {
                    imported += 1;
                    // Tags ride along in our own export; a plain OPML simply has none,
                    // and an empty list is not worth a write of its own. A failure here
                    // must not turn an imported feed into a skipped one.
                    if !entry.tags.is_empty()
                        && let Err(error) = self.set_feed_tags(&feed_id, &entry.tags)
                    {
                        tracing::warn!(
                            feed_id = %feed_id,
                            error = %error.message,
                            "could not apply imported OPML tags"
                        );
                    }
                }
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
        element = element.with_attribute((TAG_ATTRIBUTE, joined.as_str()));
    }
    element.write_empty().map(|_| ())
}

fn write_error(source: io::Error) -> AppError {
    AppError::internal("Could not write the OPML export").with_source(source)
}
