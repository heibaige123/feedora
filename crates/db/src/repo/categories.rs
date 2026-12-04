use feedora_shared::AppResult;
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

use super::db_error;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryRow {
    pub id: String,
    pub name: String,
}

pub fn list(conn: &Connection) -> AppResult<Vec<CategoryRow>> {
    let mut statement = conn
        .prepare("SELECT id, name FROM categories ORDER BY sort_order, name COLLATE NOCASE")
        .map_err(db_error)?;
    let rows = statement
        .query_map([], |row| {
            Ok(CategoryRow {
                id: row.get(0)?,
                name: row.get(1)?,
            })
        })
        .map_err(db_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error)?;
    Ok(rows)
}

pub fn find_by_name(conn: &Connection, name: &str) -> AppResult<Option<CategoryRow>> {
    conn.query_row(
        "SELECT id, name FROM categories WHERE name = ?1 COLLATE NOCASE",
        params![name],
        |row| {
            Ok(CategoryRow {
                id: row.get(0)?,
                name: row.get(1)?,
            })
        },
    )
    .optional()
    .map_err(db_error)
}

pub fn get(conn: &Connection, id: &str) -> AppResult<Option<CategoryRow>> {
    conn.query_row(
        "SELECT id, name FROM categories WHERE id = ?1",
        params![id],
        |row| {
            Ok(CategoryRow {
                id: row.get(0)?,
                name: row.get(1)?,
            })
        },
    )
    .optional()
    .map_err(db_error)
}

pub fn insert(conn: &Connection, id: &str, name: &str, now: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO categories (id, name, sort_order, created_at, updated_at)
         VALUES (?1, ?2, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM categories), ?3, ?3)",
        params![id, name, now],
    )
    .map_err(db_error)?;
    Ok(())
}

pub fn rename(conn: &Connection, id: &str, name: &str, now: &str) -> AppResult<usize> {
    conn.execute(
        "UPDATE categories SET name = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, name, now],
    )
    .map_err(db_error)
}

pub fn delete(conn: &Connection, id: &str) -> AppResult<usize> {
    conn.execute("DELETE FROM categories WHERE id = ?1", params![id])
        .map_err(db_error)
}

pub fn set_sort_order(conn: &Connection, id: &str, order: i64, now: &str) -> AppResult<usize> {
    conn.execute(
        "UPDATE categories SET sort_order = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, order, now],
    )
    .map_err(db_error)
}

/// Unread per group, counted over distinct articles.
///
/// One article can be stored under two feeds (the same link in an aggregator and in
/// the site's own feed). Summing the per-feed numbers counted it twice, so a group
/// badge could claim more unread rows than the list behind it holds.
#[derive(Debug, Clone, Copy)]
pub struct UnreadSummary {
    pub unread: i32,
    pub feed_count: i32,
}

pub fn unread_summaries(conn: &Connection) -> AppResult<Vec<(String, UnreadSummary)>> {
    let mut statement = conn
        .prepare(
            "SELECT c.id,
                    count(DISTINCT f.id) AS feed_count,
                    count(DISTINCT CASE WHEN COALESCE(rs.is_read, 0) = 0
                                        THEN fe.article_id END) AS unread
               FROM categories c
               LEFT JOIN feeds f ON f.category_id = c.id
               LEFT JOIN feed_entries fe ON fe.feed_id = f.id
               LEFT JOIN reading_states rs ON rs.article_id = fe.article_id
              GROUP BY c.id",
        )
        .map_err(db_error)?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                UnreadSummary {
                    feed_count: row.get(1)?,
                    unread: row.get(2)?,
                },
            ))
        })
        .map_err(db_error)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(db_error)
}

pub fn set_feed_category(
    conn: &Connection,
    feed_id: &str,
    category_id: Option<&str>,
    now: &str,
) -> AppResult<usize> {
    conn.execute(
        "UPDATE feeds SET category_id = ?2, updated_at = ?3 WHERE id = ?1",
        params![feed_id, category_id, now],
    )
    .map_err(db_error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repo::feeds::{self, NewFeed};
    use crate::repo::test_db;
    use crate::repo::{self, NewArticle, NewEntry};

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
    fn create_rename_and_delete_are_visible_in_list() {
        let db = test_db();
        db.with_conn(|conn| {
            insert(conn, "c1", "Tech", NOW)?;
            assert_eq!(list(conn)?.len(), 1);
            assert!(insert(conn, "c2", "Tech", NOW).is_err());

            rename(conn, "c1", "Engineering", NOW)?;
            assert_eq!(
                list(conn)?.first().map(|row| row.name.as_str()),
                Some("Engineering")
            );

            delete(conn, "c1")?;
            assert!(list(conn)?.is_empty());
            Ok(())
        })
        .expect("repository operation");
    }

    #[test]
    fn deleting_category_puts_feeds_back_to_ungrouped() {
        let db = test_db();
        db.with_conn(|conn| {
            feeds::insert(conn, &feed("f1"))?;
            insert(conn, "c1", "Tech", NOW)?;
            set_feed_category(conn, "f1", Some("c1"), NOW)?;
            assert_eq!(
                feeds::get(conn, "f1")?.and_then(|row| row.category_id),
                Some("c1".to_string())
            );

            delete(conn, "c1")?;
            assert!(feeds::get(conn, "f1")?.is_some());
            assert!(
                feeds::get(conn, "f1")?
                    .and_then(|row| row.category_id)
                    .is_none(),
                "feeds should return to ungrouped after deleting the group"
            );
            Ok(())
        })
        .expect("repository operation");
    }

    /// The same article in two feeds of one group counts once; a second article
    /// counts twice; reading it clears it once.
    #[test]
    fn a_shared_article_is_counted_once_per_group() {
        let db = test_db();
        db.with_conn(|conn| {
            insert(conn, "c1", "Tech", NOW)?;
            feeds::insert(conn, &feed("f1"))?;
            feeds::insert(conn, &feed("f2"))?;
            set_feed_category(conn, "f1", Some("c1"), NOW)?;
            set_feed_category(conn, "f2", Some("c1"), NOW)?;

            for article in ["a1", "a2"] {
                repo::articles::insert_or_get(
                    conn,
                    &NewArticle {
                        id: article.to_string(),
                        url: Some(format!("https://example.com/{article}")),
                        canonical_url_hash: Some(article.to_string()),
                        title: article.to_string(),
                        author: None,
                        summary: None,
                        image_url: None,
                        site_name: None,
                        published_at: Some(NOW.to_string()),
                        first_seen_at: NOW.to_string(),
                    },
                )?;
            }
            let entry = |id: &str, feed_id: &str, article_id: &str| NewEntry {
                id: format!("e-{id}"),
                feed_id: feed_id.to_string(),
                article_id: article_id.to_string(),
                entry_key: format!("g:{id}"),
                fetched_at: NOW.to_string(),
                created_at: NOW.to_string(),
            };
            repo::entries::insert(conn, &entry("shared-f1", "f1", "a1"))?;
            repo::entries::insert(conn, &entry("shared-f2", "f2", "a1"))?;
            repo::entries::insert(conn, &entry("own", "f2", "a2"))?;

            let tech = || {
                unread_summaries(conn).map(|summaries| {
                    summaries
                        .into_iter()
                        .find(|(id, _)| id == "c1")
                        .map(|(_, summary)| summary)
                        .expect("c1 must be listed")
                })
            };
            let before = tech()?;
            assert_eq!(before.feed_count, 2);
            assert_eq!(before.unread, 2, "a1 is one article even in two feeds");

            repo::reading::set_read(conn, "a1", true, NOW)?;
            let after = tech()?;
            assert_eq!(after.unread, 1, "reading it clears it in both feeds");
            assert_eq!(after.feed_count, 2, "feed_count is not affected by reading");
            Ok(())
        })
        .expect("repository operation");
    }
}
