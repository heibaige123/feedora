use feedora_shared::AppResult;
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

use super::db_error;

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct FeedRow {
    pub id: String,
    pub url: String,
    pub url_normalized: String,
    pub site_url: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub icon_url: Option<String>,
    pub feed_type: String,
    pub category_id: Option<String>,
    pub is_paused: bool,
    pub fetch_interval_minutes: i32,
    pub etag: Option<String>,
    pub last_modified: Option<String>,
    pub last_fetched_at: Option<String>,
    pub last_success_at: Option<String>,
    pub last_status: Option<String>,
    pub last_error_message: Option<String>,
    pub consecutive_failures: i32,
    pub next_fetch_at: Option<String>,
}

pub struct NewFeed {
    pub id: String,
    pub url: String,
    pub url_normalized: String,
    pub site_url: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub icon_url: Option<String>,
    pub feed_type: String,
    pub created_at: String,
}

pub struct FeedFetchSuccess {
    pub feed_id: String,
    pub etag: Option<String>,
    pub last_modified: Option<String>,
    pub title: Option<String>,
    pub site_url: Option<String>,
    pub description: Option<String>,
    pub icon_url: Option<String>,
    pub feed_type: Option<String>,
    pub fetched_at: String,
    pub next_fetch_at: String,
}

pub struct FeedFetchFailure {
    pub feed_id: String,
    pub error_code: String,
    pub error_message: String,
    pub fetched_at: String,
    pub next_fetch_at: String,
    pub consecutive_failures: i32,
}

const COLUMNS: &str = "id, url, url_normalized, site_url, title, description, icon_url, feed_type,
     category_id, is_paused, fetch_interval_minutes, etag, last_modified, last_fetched_at,
     last_success_at, last_status, last_error_message, consecutive_failures, next_fetch_at";

pub fn insert(conn: &Connection, feed: &NewFeed) -> AppResult<()> {
    conn.execute(
        "INSERT INTO feeds (id, url, url_normalized, site_url, title, description, icon_url,
                            feed_type, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8,
                 (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM feeds), ?9, ?9)",
        params![
            feed.id,
            feed.url,
            feed.url_normalized,
            feed.site_url,
            feed.title,
            feed.description,
            feed.icon_url,
            feed.feed_type,
            feed.created_at,
        ],
    )
    .map_err(db_error)?;
    Ok(())
}

pub fn find_by_normalized(conn: &Connection, url_normalized: &str) -> AppResult<Option<FeedRow>> {
    let sql = format!("SELECT {COLUMNS} FROM feeds WHERE url_normalized = ?1");
    conn.query_row(&sql, params![url_normalized], map_row)
        .optional()
        .map_err(db_error)
}

pub fn get(conn: &Connection, id: &str) -> AppResult<Option<FeedRow>> {
    let sql = format!("SELECT {COLUMNS} FROM feeds WHERE id = ?1");
    conn.query_row(&sql, params![id], map_row)
        .optional()
        .map_err(db_error)
}

pub fn list(conn: &Connection) -> AppResult<Vec<FeedRow>> {
    let sql = format!("SELECT {COLUMNS} FROM feeds ORDER BY sort_order, title COLLATE NOCASE");
    let mut statement = conn.prepare(&sql).map_err(db_error)?;
    let rows = statement
        .query_map([], map_row)
        .map_err(db_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error)?;
    Ok(rows)
}

pub fn delete(conn: &Connection, id: &str) -> AppResult<usize> {
    conn.execute("DELETE FROM feeds WHERE id = ?1", params![id])
        .map_err(db_error)
}

pub fn set_paused(conn: &Connection, id: &str, paused: bool, now: &str) -> AppResult<usize> {
    conn.execute(
        "UPDATE feeds SET is_paused = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, i64::from(paused), now],
    )
    .map_err(db_error)
}

pub fn set_sort_order(conn: &Connection, id: &str, order: i64, now: &str) -> AppResult<usize> {
    conn.execute(
        "UPDATE feeds SET sort_order = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, order, now],
    )
    .map_err(db_error)
}

pub fn rename(conn: &Connection, id: &str, title: &str, now: &str) -> AppResult<usize> {
    conn.execute(
        "UPDATE feeds SET title = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, title, now],
    )
    .map_err(db_error)
}

pub fn record_success(conn: &Connection, success: &FeedFetchSuccess) -> AppResult<()> {
    conn.execute(
        "UPDATE feeds SET
             etag = ?2,
             last_modified = ?3,
             title = COALESCE(?4, title),
             site_url = COALESCE(?5, site_url),
             description = COALESCE(?6, description),
             icon_url = COALESCE(?7, icon_url),
             feed_type = COALESCE(?8, feed_type),
             last_fetched_at = ?9,
             last_success_at = ?9,
             last_status = 'ok',
             last_error_code = NULL,
             last_error_message = NULL,
             consecutive_failures = 0,
             next_fetch_at = ?10,
             updated_at = ?9
         WHERE id = ?1",
        params![
            success.feed_id,
            success.etag,
            success.last_modified,
            success.title,
            success.site_url,
            success.description,
            success.icon_url,
            success.feed_type,
            success.fetched_at,
            success.next_fetch_at,
        ],
    )
    .map_err(db_error)?;
    Ok(())
}

pub fn record_not_modified(conn: &Connection, id: &str, now: &str, next: &str) -> AppResult<()> {
    conn.execute(
        "UPDATE feeds SET last_fetched_at = ?2, last_success_at = ?2, last_status = 'not_modified',
             last_error_code = NULL, last_error_message = NULL, consecutive_failures = 0,
             next_fetch_at = ?3, updated_at = ?2
         WHERE id = ?1",
        params![id, now, next],
    )
    .map_err(db_error)?;
    Ok(())
}

pub fn record_failure(conn: &Connection, failure: &FeedFetchFailure) -> AppResult<()> {
    conn.execute(
        "UPDATE feeds SET last_fetched_at = ?2, last_status = 'error',
             last_error_code = ?3, last_error_message = ?4, consecutive_failures = ?5,
             next_fetch_at = ?6, updated_at = ?2
         WHERE id = ?1",
        params![
            failure.feed_id,
            failure.fetched_at,
            failure.error_code,
            failure.error_message,
            failure.consecutive_failures,
            failure.next_fetch_at,
        ],
    )
    .map_err(db_error)?;
    Ok(())
}

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<FeedRow> {
    Ok(FeedRow {
        id: row.get(0)?,
        url: row.get(1)?,
        url_normalized: row.get(2)?,
        site_url: row.get(3)?,
        title: row.get(4)?,
        description: row.get(5)?,
        icon_url: row.get(6)?,
        feed_type: row.get(7)?,
        category_id: row.get(8)?,
        is_paused: row.get::<_, i64>(9)? != 0,
        fetch_interval_minutes: row.get(10)?,
        etag: row.get(11)?,
        last_modified: row.get(12)?,
        last_fetched_at: row.get(13)?,
        last_success_at: row.get(14)?,
        last_status: row.get(15)?,
        last_error_message: row.get(16)?,
        consecutive_failures: row.get(17)?,
        next_fetch_at: row.get(18)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repo::test_db;

    fn new_feed(id: &str, url: &str) -> NewFeed {
        NewFeed {
            id: id.to_string(),
            url: url.to_string(),
            url_normalized: url.to_string(),
            site_url: None,
            title: "Example".to_string(),
            description: None,
            icon_url: None,
            feed_type: "rss".to_string(),
            created_at: "2026-11-30T00:00:00.000Z".to_string(),
        }
    }

    #[test]
    fn insert_then_find_and_list() {
        let db = test_db();
        db.with_conn(|conn| {
            insert(conn, &new_feed("f1", "https://e.com/rss"))?;
            assert!(find_by_normalized(conn, "https://e.com/rss")?.is_some());
            assert_eq!(list(conn)?.len(), 1);
            assert!(insert(conn, &new_feed("f2", "https://e.com/rss")).is_err());
            Ok(())
        })
        .expect("repository operation");
    }

    #[test]
    fn success_resets_failures_and_failure_sets_next_fetch() {
        let db = test_db();
        db.with_conn(|conn| {
            insert(conn, &new_feed("f1", "https://e.com/rss"))?;
            record_failure(
                conn,
                &FeedFetchFailure {
                    feed_id: "f1".into(),
                    error_code: "network".into(),
                    error_message: "timeout".into(),
                    fetched_at: "2026-11-30T00:00:00.000Z".into(),
                    next_fetch_at: "2026-11-30T00:05:00.000Z".into(),
                    consecutive_failures: 2,
                },
            )?;
            let failed = get(conn, "f1")?.expect("present");
            assert_eq!(failed.consecutive_failures, 2);
            assert_eq!(failed.last_status.as_deref(), Some("error"));

            record_not_modified(
                conn,
                "f1",
                "2026-11-30T01:00:00.000Z",
                "2026-11-30T02:00:00.000Z",
            )?;
            let recovered = get(conn, "f1")?.expect("present");
            assert_eq!(recovered.consecutive_failures, 0);
            assert_eq!(recovered.last_status.as_deref(), Some("not_modified"));
            assert!(recovered.last_error_message.is_none());
            Ok(())
        })
        .expect("repository operation");
    }

    #[test]
    fn delete_cascades_entries() {
        let db = test_db();
        db.with_conn(|conn| {
            insert(conn, &new_feed("f1", "https://e.com/rss"))?;
            delete(conn, "f1")?;
            assert!(get(conn, "f1")?.is_none());
            Ok(())
        })
        .expect("repository operation");
    }
}
