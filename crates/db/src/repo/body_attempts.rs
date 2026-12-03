//! Bookkeeping for body fetches that failed.
//!
//! The policy (how long to wait, when to give up) lives in `feedora_core`; this
//! module only stores the outcome of the last attempt so a restart keeps it.

use feedora_shared::AppResult;
use rusqlite::{Connection, OptionalExtension, params};

use crate::repo::db_error;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Attempt {
    pub attempts: i32,
    pub last_attempt_at: String,
    pub next_attempt_at: String,
    pub last_error: Option<String>,
}

pub fn get(conn: &Connection, article_id: &str) -> AppResult<Option<Attempt>> {
    conn.query_row(
        "SELECT attempts, last_attempt_at, next_attempt_at, last_error
         FROM article_body_attempts WHERE article_id = ?1",
        params![article_id],
        |row| {
            Ok(Attempt {
                attempts: row.get(0)?,
                last_attempt_at: row.get(1)?,
                next_attempt_at: row.get(2)?,
                last_error: row.get(3)?,
            })
        },
    )
    .optional()
    .map_err(db_error)
}

/// Records one failure and returns the new attempt count. Upserting keeps the
/// table to one row per article, which is all the backoff needs.
pub fn record_failure(
    conn: &Connection,
    article_id: &str,
    now: &str,
    next_attempt_at: &str,
    error: Option<&str>,
) -> AppResult<i32> {
    conn.execute(
        "INSERT INTO article_body_attempts
             (article_id, attempts, last_attempt_at, next_attempt_at, last_error)
         VALUES (?1, 1, ?2, ?3, ?4)
         ON CONFLICT(article_id) DO UPDATE SET
             attempts = article_body_attempts.attempts + 1,
             last_attempt_at = excluded.last_attempt_at,
             next_attempt_at = excluded.next_attempt_at,
             last_error = excluded.last_error",
        params![article_id, now, next_attempt_at, error],
    )
    .map_err(db_error)?;

    conn.query_row(
        "SELECT attempts FROM article_body_attempts WHERE article_id = ?1",
        params![article_id],
        |row| row.get(0),
    )
    .map_err(db_error)
}

/// A stored body is the only proof the attempt was worth it, so success forgets.
pub fn clear(conn: &Connection, article_id: &str) -> AppResult<()> {
    conn.execute(
        "DELETE FROM article_body_attempts WHERE article_id = ?1",
        params![article_id],
    )
    .map_err(db_error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repo::test_db;
    use crate::repo::{NewArticle, NewEntry, NewFeed};

    const NOW: &str = "2026-12-03T00:00:00.000Z";

    fn seed(db: &crate::Database) {
        db.with_conn(|conn| {
            crate::repo::feeds::insert(
                conn,
                &NewFeed {
                    id: "f1".into(),
                    url: "https://example.com/rss".into(),
                    url_normalized: "https://example.com/rss".into(),
                    site_url: None,
                    title: "Example".into(),
                    description: None,
                    icon_url: None,
                    feed_type: "rss".into(),
                    created_at: NOW.into(),
                },
            )?;
            let article_id = crate::repo::articles::insert_or_get(
                conn,
                &NewArticle {
                    id: "a1".into(),
                    url: Some("https://example.com/1".into()),
                    canonical_url_hash: Some("h1".into()),
                    title: "Post".into(),
                    author: None,
                    summary: None,
                    image_url: None,
                    site_name: None,
                    published_at: None,
                    first_seen_at: NOW.into(),
                },
            )?;
            crate::repo::entries::insert(
                conn,
                &NewEntry {
                    id: "e1".into(),
                    feed_id: "f1".into(),
                    article_id,
                    entry_key: "k1".into(),
                    fetched_at: NOW.into(),
                    created_at: NOW.into(),
                },
            )?;
            Ok(())
        })
        .expect("seed");
    }

    #[test]
    fn a_fresh_article_has_no_attempt() {
        let db = test_db();
        seed(&db);
        let attempt = db.with_conn(|conn| get(conn, "a1")).expect("read attempt");
        assert_eq!(attempt, None);
    }

    #[test]
    fn failures_accumulate_and_carry_the_due_time() {
        let db = test_db();
        seed(&db);

        let first = db
            .with_conn(|conn| {
                record_failure(conn, "a1", NOW, "2026-12-03T00:10:00.000Z", Some("timeout"))
            })
            .expect("record first failure");
        assert_eq!(first, 1);

        let second = db
            .with_conn(|conn| {
                record_failure(conn, "a1", NOW, "2026-12-03T01:00:00.000Z", Some("timeout"))
            })
            .expect("record second failure");
        assert_eq!(second, 2);

        let attempt = db
            .with_conn(|conn| get(conn, "a1"))
            .expect("read attempt")
            .expect("an attempt is stored");
        assert_eq!(attempt.attempts, 2);
        assert_eq!(attempt.next_attempt_at, "2026-12-03T01:00:00.000Z");
        assert_eq!(attempt.last_error.as_deref(), Some("timeout"));
    }

    #[test]
    fn success_forgets_the_attempts() {
        let db = test_db();
        seed(&db);
        db.with_conn(|conn| {
            record_failure(conn, "a1", NOW, "2026-12-03T00:10:00.000Z", None)?;
            clear(conn, "a1")?;
            assert_eq!(get(conn, "a1")?, None);
            Ok(())
        })
        .expect("record and clear");
    }

    #[test]
    fn deleting_the_article_takes_the_attempt_with_it() {
        let db = test_db();
        seed(&db);
        db.with_conn(|conn| {
            record_failure(conn, "a1", NOW, "2026-12-03T00:10:00.000Z", None)?;
            conn.execute("DELETE FROM articles WHERE id = 'a1'", [])
                .map_err(db_error)?;
            assert_eq!(get(conn, "a1")?, None);
            Ok(())
        })
        .expect("delete article");
    }
}
