use feedora_shared::AppResult;
use rusqlite::{Connection, params};

use super::db_error;

pub fn start(conn: &Connection, feed_id: &str, started_at: &str) -> AppResult<i64> {
    conn.execute(
        "INSERT INTO feed_fetch_logs (feed_id, started_at, status) VALUES (?1, ?2, 'error')",
        params![feed_id, started_at],
    )
    .map_err(db_error)?;
    Ok(conn.last_insert_rowid())
}

pub fn prune(conn: &Connection, keep_per_feed: i64) -> AppResult<usize> {
    conn.execute(
        "DELETE FROM feed_fetch_logs
         WHERE id NOT IN (
             SELECT id FROM (
                 SELECT id, ROW_NUMBER() OVER (
                     PARTITION BY feed_id ORDER BY started_at DESC, id DESC
                 ) AS rank
                 FROM feed_fetch_logs
             ) WHERE rank <= ?1
         )",
        params![keep_per_feed.max(1)],
    )
    .map_err(db_error)
}

pub struct Finished {
    pub status: &'static str,
    pub http_status: Option<i32>,
    pub duration_ms: i32,
    pub items_found: i32,
    pub items_new: i32,
    pub bytes: Option<i32>,
    pub error_code: Option<String>,
    pub error_message: Option<String>,
}

pub fn finish(conn: &Connection, log_id: i64, finished_at: &str, done: &Finished) -> AppResult<()> {
    conn.execute(
        "UPDATE feed_fetch_logs SET
             finished_at = ?2, status = ?3, http_status = ?4, duration_ms = ?5,
             items_found = ?6, items_new = ?7, bytes = ?8, error_code = ?9, error_message = ?10
         WHERE id = ?1",
        params![
            log_id,
            finished_at,
            done.status,
            done.http_status,
            done.duration_ms,
            done.items_found,
            done.items_new,
            done.bytes,
            done.error_code,
            done.error_message,
        ],
    )
    .map_err(db_error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repo::test_db;

    #[test]
    fn start_then_finish_updates_the_row() {
        let db = test_db();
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
            let id = start(conn, "f1", "2026-11-30T00:00:00.000Z")?;
            finish(
                conn,
                id,
                "2026-11-30T00:00:01.000Z",
                &Finished {
                    status: "ok",
                    http_status: Some(200),
                    duration_ms: 1000,
                    items_found: 10,
                    items_new: 3,
                    bytes: Some(2048),
                    error_code: None,
                    error_message: None,
                },
            )?;
            let (status, new): (String, i64) = conn
                .query_row(
                    "SELECT status, items_new FROM feed_fetch_logs WHERE id = ?1",
                    params![id],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .map_err(db_error)?;
            assert_eq!(status, "ok");
            assert_eq!(new, 3);
            Ok(())
        })
        .expect("repository operation");
    }
}
