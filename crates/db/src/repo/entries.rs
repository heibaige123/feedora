use feedora_shared::AppResult;
use rusqlite::{Connection, OptionalExtension, params};

use super::db_error;

pub struct NewEntry {
    pub id: String,
    pub feed_id: String,
    pub article_id: String,
    pub entry_key: String,
    pub fetched_at: String,
    pub created_at: String,
}

impl NewEntry {
    /// The row for an entry being stored now, with the app-generated id. Callers that
    /// do not know the article id yet (`insert_or_get` may dedupe to an existing row)
    /// build it after that lookup, which is why this takes the id as an argument.
    pub fn new(feed_id: &str, article_id: &str, entry_key: &str, at: &str) -> Self {
        Self {
            id: crate::repo::new_id(),
            feed_id: feed_id.to_string(),
            article_id: article_id.to_string(),
            entry_key: entry_key.to_string(),
            fetched_at: at.to_string(),
            created_at: at.to_string(),
        }
    }
}

pub fn insert(conn: &Connection, entry: &NewEntry) -> AppResult<bool> {
    let changed = conn
        .execute(
            "INSERT OR IGNORE INTO feed_entries
                 (id, feed_id, article_id, entry_key, fetched_at, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                entry.id,
                entry.feed_id,
                entry.article_id,
                entry.entry_key,
                entry.fetched_at,
                entry.created_at,
            ],
        )
        .map_err(db_error)?;
    Ok(changed > 0)
}

pub fn exists(conn: &Connection, feed_id: &str, entry_key: &str) -> AppResult<bool> {
    let found: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM feed_entries WHERE feed_id = ?1 AND entry_key = ?2)",
            params![feed_id, entry_key],
            |row| row.get(0),
        )
        .map_err(db_error)?;
    Ok(found)
}

/// Whether this feed still holds anything locally. A refresh trusts a `304` only
/// when it does, because eviction and purge delete the articles but keep the row.
pub fn any(conn: &Connection, feed_id: &str) -> AppResult<bool> {
    let found: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM feed_entries WHERE feed_id = ?1)",
            params![feed_id],
            |row| row.get(0),
        )
        .map_err(db_error)?;
    Ok(found)
}

/// Every key this feed already stored, in one query. A refresh uses it to skip the
/// sanitising and text extraction that would be thrown away a line later.
pub fn keys(conn: &Connection, feed_id: &str) -> AppResult<std::collections::HashSet<String>> {
    let mut statement = conn
        .prepare("SELECT entry_key FROM feed_entries WHERE feed_id = ?1")
        .map_err(db_error)?;
    let rows = statement
        .query_map(params![feed_id], |row| row.get(0))
        .map_err(db_error)?
        .collect::<Result<std::collections::HashSet<String>, _>>()
        .map_err(db_error)?;
    Ok(rows)
}

/// Keys whose stored body a later fetch may replace: no body at all, or one that came
/// from the feed rather than from the reader's page extraction. Used to re-check the
/// newest entries of a feed that fixed a teaser into a full post.
pub fn keys_with_replaceable_body(
    conn: &Connection,
    feed_id: &str,
) -> AppResult<std::collections::HashSet<String>> {
    let mut statement = conn
        .prepare(
            "SELECT fe.entry_key FROM feed_entries fe
              LEFT JOIN article_contents ac ON ac.article_id = fe.article_id
             WHERE fe.feed_id = ?1 AND (ac.article_id IS NULL OR ac.source <> 'readability')",
        )
        .map_err(db_error)?;
    let rows = statement
        .query_map(params![feed_id], |row| row.get(0))
        .map_err(db_error)?
        .collect::<Result<std::collections::HashSet<String>, _>>()
        .map_err(db_error)?;
    Ok(rows)
}

/// The article a feed's entry points at; `None` when the entry is gone.
pub fn article_id(conn: &Connection, feed_id: &str, entry_key: &str) -> AppResult<Option<String>> {
    conn.query_row(
        "SELECT article_id FROM feed_entries WHERE feed_id = ?1 AND entry_key = ?2",
        params![feed_id, entry_key],
        |row| row.get(0),
    )
    .optional()
    .map_err(db_error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repo::{NewArticle, test_db};

    fn seed(db: &crate::Database) {
        db.with_conn(|conn| {
            crate::repo::feeds::insert(
                conn,
                &crate::repo::NewFeed {
                    id: "f1".into(),
                    url: "https://e.com/rss".into(),
                    url_normalized: "https://e.com/rss".into(),
                    site_url: None,
                    title: "Source".into(),
                    description: None,
                    icon_url: None,
                    feed_type: "rss".into(),
                    created_at: "2026-11-30T00:00:00.000Z".into(),
                },
            )?;
            crate::repo::articles::insert_or_get(
                conn,
                &NewArticle {
                    id: "a1".into(),
                    url: Some("https://e.com/1".into()),
                    canonical_url_hash: Some("h1".into()),
                    title: "Article".into(),
                    author: None,
                    summary: None,
                    image_url: None,
                    site_name: None,
                    published_at: None,
                    first_seen_at: "2026-11-30T00:00:00.000Z".into(),
                },
            )?;
            Ok(())
        })
        .expect("seed");
    }

    fn entry(key: &str) -> NewEntry {
        NewEntry {
            id: format!("e-{key}"),
            feed_id: "f1".into(),
            article_id: "a1".into(),
            entry_key: key.into(),
            fetched_at: "2026-11-30T00:00:00.000Z".into(),
            created_at: "2026-11-30T00:00:00.000Z".into(),
        }
    }

    #[test]
    fn any_reports_whether_a_feed_still_holds_anything() {
        let db = test_db();
        seed(&db);
        db.with_conn(|conn| {
            assert!(!any(conn, "f1")?);
            insert(conn, &entry("g:1"))?;
            assert!(any(conn, "f1")?);
            assert!(!any(conn, "f2")?, "another feed's entries are not borrowed");
            Ok(())
        })
        .expect("repository operation");
    }

    #[test]
    fn insert_is_idempotent_per_feed_and_key() {
        let db = test_db();
        seed(&db);
        db.with_conn(|conn| {
            assert!(insert(conn, &entry("g:1"))?);
            assert!(!insert(conn, &entry("g:1"))?);
            assert!(exists(conn, "f1", "g:1")?);
            assert!(!exists(conn, "f1", "g:2")?);
            Ok(())
        })
        .expect("repository operation");
    }
}
