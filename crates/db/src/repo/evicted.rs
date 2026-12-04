//! The memory a cascade delete cannot keep.
//!
//! A cap eviction deletes `articles`, and `feed_entries` goes with the row. Without a
//! record, the next refresh offers those entries again, stores them, and evicts them
//! again — a loop that never settles once the library sits at its cap. This module
//! stores the (feed, entry key) pairs that were removed, so ingestion can skip them
//! until the feed's own window has moved past them.
//!
//! Only an eviction the application decided on writes here. A manual purge
//! (`repo::storage::clear_articles`) deletes without remembering, or the reader would
//! be left with an empty app that refuses to refill for a month.
//!
//! The retention cutoff is a parameter, never a constant here: how long a deleted
//! entry stays remembered is a product decision owned by `crates/core`.

use std::collections::HashSet;

use feedora_shared::AppResult;
use rusqlite::{Connection, params};

use super::db_error;

/// Records the keys the eviction took and forgets the ones older than `cutoff`, in
/// the caller's transaction: the same batch that deletes an article must remember it,
/// or a crash in between re-opens the loop.
pub fn remember(
    conn: &Connection,
    entries: &[(String, String)],
    now: &str,
    cutoff: &str,
) -> AppResult<()> {
    conn.execute(
        "DELETE FROM evicted_entries WHERE evicted_at < ?1",
        [cutoff],
    )
    .map_err(db_error)?;
    let mut statement = conn
        .prepare(
            "INSERT INTO evicted_entries (feed_id, entry_key, evicted_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(feed_id, entry_key) DO UPDATE SET evicted_at = excluded.evicted_at",
        )
        .map_err(db_error)?;
    for (feed_id, entry_key) in entries {
        statement
            .execute(params![feed_id, entry_key, now])
            .map_err(db_error)?;
    }
    Ok(())
}

/// Keys of this feed that were evicted after `cutoff`: ingestion skips them instead of
/// storing an article the cap will delete again on the same day.
pub fn keys_since(conn: &Connection, feed_id: &str, cutoff: &str) -> AppResult<HashSet<String>> {
    let mut statement = conn
        .prepare("SELECT entry_key FROM evicted_entries WHERE feed_id = ?1 AND evicted_at >= ?2")
        .map_err(db_error)?;
    let rows = statement
        .query_map(params![feed_id, cutoff], |row| row.get::<_, String>(0))
        .map_err(db_error)?
        .collect::<Result<HashSet<String>, _>>()
        .map_err(db_error)?;
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repo::{self, NewFeed, test_db};

    const NOW: &str = "2026-12-04T00:00:00.000Z";
    const CUTOFF: &str = "2026-11-04T00:00:00.000Z";

    fn seed_feed(db: &crate::Database, id: &str) {
        db.with_conn(|conn| {
            repo::feeds::insert(
                conn,
                &NewFeed {
                    id: id.to_string(),
                    url: format!("https://{id}.example.com/rss"),
                    url_normalized: format!("https://{id}.example.com/rss"),
                    site_url: None,
                    title: id.to_string(),
                    description: None,
                    icon_url: None,
                    feed_type: "rss".to_string(),
                    created_at: NOW.to_string(),
                },
            )
        })
        .expect("seed feed");
    }

    #[test]
    fn remembers_keys_only_inside_the_retention_window() {
        let db = test_db();
        seed_feed(&db, "f1");
        seed_feed(&db, "f2");
        db.with_conn(|conn| {
            remember(
                conn,
                &[
                    ("f1".to_string(), "g:old".to_string()),
                    ("f1".to_string(), "g:new".to_string()),
                ],
                NOW,
                CUTOFF,
            )?;
            // Age one row past the window: it must be pruned, not skipped forever.
            conn.execute(
                "UPDATE evicted_entries SET evicted_at = '2026-10-01T00:00:00.000Z'
                  WHERE entry_key = 'g:old'",
                [],
            )
            .map_err(db_error)?;
            remember(
                conn,
                &[("f2".to_string(), "g:other".to_string())],
                NOW,
                CUTOFF,
            )?;

            let f1 = keys_since(conn, "f1", CUTOFF)?;
            assert_eq!(f1, HashSet::from(["g:new".to_string()]));
            assert_eq!(
                keys_since(conn, "f2", CUTOFF)?,
                HashSet::from(["g:other".to_string()]),
                "another feed's keys must not leak into this one"
            );
            let rows: i64 = conn
                .query_row("SELECT count(*) FROM evicted_entries", [], |row| row.get(0))
                .map_err(db_error)?;
            assert_eq!(rows, 2, "the expired row is pruned on the next write");
            Ok(())
        })
        .expect("remember and read back");
    }
}
