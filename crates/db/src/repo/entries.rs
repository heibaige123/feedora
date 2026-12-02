use feedora_shared::AppResult;
use rusqlite::{Connection, params};

use super::db_error;

pub struct NewEntry {
    pub id: String,
    pub feed_id: String,
    pub article_id: String,
    pub entry_key: String,
    pub guid: Option<String>,
    pub url: Option<String>,
    pub title: String,
    pub summary: Option<String>,
    pub author: Option<String>,
    pub published_at: Option<String>,
    pub fetched_at: String,
    pub created_at: String,
}

pub fn insert(conn: &Connection, entry: &NewEntry) -> AppResult<bool> {
    let changed = conn
        .execute(
            "INSERT OR IGNORE INTO feed_entries
                 (id, feed_id, article_id, entry_key, guid, url, title, summary, author,
                  published_at, fetched_at, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                entry.id,
                entry.feed_id,
                entry.article_id,
                entry.entry_key,
                entry.guid,
                entry.url,
                entry.title,
                entry.summary,
                entry.author,
                entry.published_at,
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
            guid: None,
            url: None,
            title: "Article".into(),
            summary: None,
            author: None,
            published_at: None,
            fetched_at: "2026-11-30T00:00:00.000Z".into(),
            created_at: "2026-11-30T00:00:00.000Z".into(),
        }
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
