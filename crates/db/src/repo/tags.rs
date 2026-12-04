use feedora_shared::AppResult;
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

use super::db_error;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TagRow {
    pub id: String,
    pub name: String,
}

pub fn list(conn: &Connection) -> AppResult<Vec<TagRow>> {
    let mut statement = conn
        .prepare("SELECT id, name FROM feed_tags ORDER BY name COLLATE NOCASE")
        .map_err(db_error)?;
    let rows = statement
        .query_map([], map_tag)
        .map_err(db_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error)?;
    Ok(rows)
}

pub fn links(conn: &Connection) -> AppResult<Vec<(String, TagRow)>> {
    let mut statement = conn
        .prepare(
            "SELECT l.feed_id, t.id, t.name
             FROM feed_tag_links l
             JOIN feed_tags t ON t.id = l.tag_id
             ORDER BY t.name COLLATE NOCASE",
        )
        .map_err(db_error)?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                TagRow {
                    id: row.get(1)?,
                    name: row.get(2)?,
                },
            ))
        })
        .map_err(db_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error)?;
    Ok(rows)
}

/// The tags of one feed.
///
/// The export asks this once per feed; `links` reads and joins the whole library,
/// so using it there made the cost grow with the feeds it was iterating over.
/// `feed_tag_links` is keyed by `(feed_id, tag_id)`, so this is a primary-key read.
pub fn of_feed(conn: &Connection, feed_id: &str) -> AppResult<Vec<TagRow>> {
    let mut statement = conn
        .prepare(
            "SELECT t.id, t.name
               FROM feed_tag_links l
               JOIN feed_tags t ON t.id = l.tag_id
              WHERE l.feed_id = ?1
              ORDER BY t.name COLLATE NOCASE",
        )
        .map_err(db_error)?;
    let rows = statement
        .query_map(params![feed_id], map_tag)
        .map_err(db_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error)?;
    Ok(rows)
}

pub fn find_by_name(conn: &Connection, name: &str) -> AppResult<Option<TagRow>> {
    conn.query_row(
        "SELECT id, name FROM feed_tags WHERE name = ?1 COLLATE NOCASE",
        params![name],
        map_tag,
    )
    .optional()
    .map_err(db_error)
}

pub fn ensure(conn: &Connection, id: &str, name: &str, now: &str) -> AppResult<TagRow> {
    if let Some(existing) = find_by_name(conn, name)? {
        return Ok(existing);
    }
    conn.execute(
        "INSERT INTO feed_tags (id, name, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)",
        params![id, name, now],
    )
    .map_err(db_error)?;
    Ok(TagRow {
        id: id.to_string(),
        name: name.to_string(),
    })
}

pub fn rename(conn: &Connection, id: &str, name: &str, now: &str) -> AppResult<usize> {
    conn.execute(
        "UPDATE feed_tags SET name = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, name, now],
    )
    .map_err(db_error)
}

pub fn get(conn: &Connection, id: &str) -> AppResult<Option<TagRow>> {
    conn.query_row(
        "SELECT id, name FROM feed_tags WHERE id = ?1",
        params![id],
        map_tag,
    )
    .optional()
    .map_err(db_error)
}

pub fn delete(conn: &Connection, id: &str) -> AppResult<usize> {
    conn.execute("DELETE FROM feed_tags WHERE id = ?1", params![id])
        .map_err(db_error)
}

pub fn set_feed_tags(
    conn: &Connection,
    feed_id: &str,
    tag_ids: &[String],
    now: &str,
) -> AppResult<()> {
    conn.execute(
        "DELETE FROM feed_tag_links WHERE feed_id = ?1",
        params![feed_id],
    )
    .map_err(db_error)?;
    for tag_id in tag_ids {
        conn.execute(
            "INSERT OR IGNORE INTO feed_tag_links (feed_id, tag_id, created_at) VALUES (?1, ?2, ?3)",
            params![feed_id, tag_id, now],
        )
        .map_err(db_error)?;
    }
    Ok(())
}

pub fn prune_orphans(conn: &Connection) -> AppResult<usize> {
    conn.execute(
        "DELETE FROM feed_tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM feed_tag_links)",
        [],
    )
    .map_err(db_error)
}

fn map_tag(row: &rusqlite::Row<'_>) -> rusqlite::Result<TagRow> {
    Ok(TagRow {
        id: row.get(0)?,
        name: row.get(1)?,
    })
}

/// Unread per tag, counted over distinct articles for the same reason groups are:
/// one link can sit in two tagged feeds, and adding the per-feed numbers counted it
/// twice.
pub fn unread_summaries(
    conn: &Connection,
) -> AppResult<Vec<(String, super::categories::UnreadSummary)>> {
    let mut statement = conn
        .prepare(
            "SELECT t.id,
                    count(DISTINCT l.feed_id) AS feed_count,
                    count(DISTINCT CASE WHEN COALESCE(rs.is_read, 0) = 0
                                        THEN fe.article_id END) AS unread
               FROM feed_tags t
               LEFT JOIN feed_tag_links l ON l.tag_id = t.id
               LEFT JOIN feed_entries fe ON fe.feed_id = l.feed_id
               LEFT JOIN reading_states rs ON rs.article_id = fe.article_id
              GROUP BY t.id",
        )
        .map_err(db_error)?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                super::categories::UnreadSummary {
                    feed_count: row.get(1)?,
                    unread: row.get(2)?,
                },
            ))
        })
        .map_err(db_error)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(db_error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repo::feeds::{self, NewFeed};
    use crate::repo::test_db;

    const NOW: &str = "2026-12-01T00:00:00.000Z";

    fn feed(id: &str) -> NewFeed {
        NewFeed {
            id: id.to_string(),
            url: format!("https://{id}.example.com/rss"),
            url_normalized: format!("https://{id}.example.com/rss"),
            site_url: None,
            title: id.to_string(),
            description: None,
            icon_url: None,
            feed_type: "rss".to_string(),
            created_at: NOW.to_string(),
        }
    }

    #[test]
    fn a_shared_article_is_counted_once_per_tag() {
        let db = test_db();
        db.with_conn(|conn| {
            let tag = ensure(conn, "t1", "Rust", NOW)?;
            feeds::insert(conn, &feed("f1"))?;
            feeds::insert(conn, &feed("f2"))?;
            set_feed_tags(conn, "f1", std::slice::from_ref(&tag.id), NOW)?;
            set_feed_tags(conn, "f2", std::slice::from_ref(&tag.id), NOW)?;

            crate::repo::articles::insert_or_get(
                conn,
                &crate::repo::NewArticle {
                    id: "a1".to_string(),
                    url: Some("https://example.com/1".to_string()),
                    canonical_url_hash: Some("a1".to_string()),
                    title: "a1".to_string(),
                    author: None,
                    summary: None,
                    image_url: None,
                    site_name: None,
                    published_at: Some(NOW.to_string()),
                    first_seen_at: NOW.to_string(),
                },
            )?;
            for feed_id in ["f1", "f2"] {
                crate::repo::entries::insert(
                    conn,
                    &crate::repo::NewEntry {
                        id: format!("e-{feed_id}"),
                        feed_id: feed_id.to_string(),
                        article_id: "a1".to_string(),
                        entry_key: format!("g-{feed_id}"),
                        fetched_at: NOW.to_string(),
                        created_at: NOW.to_string(),
                    },
                )?;
            }

            let summary = unread_summaries(conn)?
                .into_iter()
                .find(|(id, _)| id == "t1")
                .map(|(_, summary)| summary)
                .expect("t1 must be listed");
            assert_eq!(summary.feed_count, 2);
            assert_eq!(summary.unread, 1, "one article, two tagged feeds");
            Ok(())
        })
        .expect("repository operation");
    }

    #[test]
    fn ensure_reuses_existing_name_ignoring_case() {
        let db = test_db();
        db.with_conn(|conn| {
            let first = ensure(conn, "t1", "Rust", NOW)?;
            let second = ensure(conn, "t2", "rust", NOW)?;
            assert_eq!(
                first.id, second.id,
                "case-insensitive names should resolve to one tag"
            );
            assert_eq!(list(conn)?.len(), 1);
            Ok(())
        })
        .expect("repository operation");
    }

    #[test]
    fn set_tags_replaces_previous_set() {
        let db = test_db();
        db.with_conn(|conn| {
            feeds::insert(conn, &feed("f1"))?;
            let rust = ensure(conn, "t1", "Rust", NOW)?;
            let web = ensure(conn, "t2", "Web", NOW)?;

            set_feed_tags(conn, "f1", &[rust.id, web.id.clone()], NOW)?;
            assert_eq!(links(conn)?.len(), 2);

            set_feed_tags(conn, "f1", std::slice::from_ref(&web.id), NOW)?;
            let rows = links(conn)?;
            assert_eq!(rows.len(), 1);
            assert_eq!(rows.first().map(|(_, tag)| tag.name.as_str()), Some("Web"));
            Ok(())
        })
        .expect("repository operation");
    }

    #[test]
    fn deleting_feed_cascades_links_and_prune_removes_orphans() {
        let db = test_db();
        db.with_conn(|conn| {
            feeds::insert(conn, &feed("f1"))?;
            let tag = ensure(conn, "t1", "Temp", NOW)?;
            set_feed_tags(conn, "f1", std::slice::from_ref(&tag.id), NOW)?;

            feeds::delete(conn, "f1")?;
            assert!(
                links(conn)?.is_empty(),
                "deleting the feed should remove link rows"
            );

            assert_eq!(prune_orphans(conn)?, 1);
            assert!(list(conn)?.is_empty(), "orphan tags should be pruned");
            Ok(())
        })
        .expect("repository operation");
    }
}
