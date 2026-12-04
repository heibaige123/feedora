use feedora_shared::AppResult;
use rusqlite::Connection;

use super::db_error;

/// Live pages are what the reader actually holds; freed pages stay in the file
/// until a `VACUUM` hands them back, so the cap has to be measured on the former.
#[derive(Debug, Clone, Copy, Default)]
pub struct Usage {
    pub live_bytes: i64,
    pub free_bytes: i64,
}

pub fn usage(conn: &Connection) -> AppResult<Usage> {
    let page_size: i64 = pragma(conn, "PRAGMA page_size")?;
    let page_count: i64 = pragma(conn, "PRAGMA page_count")?;
    let free_pages: i64 = pragma(conn, "PRAGMA freelist_count")?;
    let live_pages = (page_count - free_pages).max(0);
    Ok(Usage {
        live_bytes: live_pages * page_size,
        free_bytes: free_pages * page_size,
    })
}

/// The order this deletes in, and why it is not publication date.
///
/// An opened article has been consumed: it is the first thing a full library can
/// lose, oldest open first. Never-opened articles come after every opened one, and
/// among themselves keep the date order — the unread backlog is the last thing to
/// go, but a cap that can never be met would be worse than a late one. Starred is
/// never deleted, so the cap may stay above the limit rather than drop a pick.
pub fn oldest_unstarred(conn: &Connection, limit: i64) -> AppResult<Vec<String>> {
    let mut statement = conn
        .prepare(
            "SELECT a.id FROM articles a
              LEFT JOIN reading_states r ON r.article_id = a.id
              WHERE COALESCE(r.is_starred, 0) = 0
              ORDER BY (r.last_opened_at IS NULL) ASC,
                       r.last_opened_at ASC,
                       COALESCE(a.published_at, a.first_seen_at) ASC,
                       a.id ASC
              LIMIT ?1",
        )
        .map_err(db_error)?;
    let rows = statement
        .query_map([limit], |row| row.get::<_, String>(0))
        .map_err(db_error)?;
    rows.collect::<Result<Vec<String>, _>>().map_err(db_error)
}

/// One transaction for the batch: the related rows go with the article through
/// the schema's cascades, and a half-evicted batch is never observable.
///
/// The entries the cascade takes are written to `evicted_entries` in the same
/// transaction — deleting without remembering is what makes a refresh store the same
/// articles again — and the rows older than `cutoff` are pruned on the way through.
pub fn delete_articles(
    conn: &Connection,
    ids: &[String],
    now: &str,
    cutoff: &str,
) -> AppResult<usize> {
    delete_rows(conn, ids, Some((now, cutoff)))
}

/// The same delete, **without** remembering the entry keys: the next refresh may
/// store those entries again.
///
/// Only a reader's own "clear the library" uses this. A cap eviction is the
/// application taking something away, so re-storing it straight away would loop;
/// a clear is a request for space, and blacklisting the feed's current window for a
/// month would leave the reader with an empty app that refuses to refill.
pub fn clear_articles(conn: &Connection, ids: &[String]) -> AppResult<usize> {
    delete_rows(conn, ids, None)
}

fn delete_rows(
    conn: &Connection,
    ids: &[String],
    memory: Option<(&str, &str)>,
) -> AppResult<usize> {
    if ids.is_empty() {
        return Ok(0);
    }
    let tx = conn.unchecked_transaction().map_err(db_error)?;
    let entries = match memory {
        Some(_) => entry_keys(&tx, ids)?,
        None => Vec::new(),
    };
    let mut removed = 0;
    {
        let mut statement = tx
            .prepare("DELETE FROM articles WHERE id = ?1")
            .map_err(db_error)?;
        for id in ids {
            removed += statement.execute([id]).map_err(db_error)?;
        }
    }
    if let Some((now, cutoff)) = memory {
        super::evicted::remember(&tx, &entries, now, cutoff)?;
    }
    tx.commit().map_err(db_error)?;
    Ok(removed)
}

/// Every (feed, entry key) pair one of these articles was stored under, read before
/// the delete so the tombstone carries the key the next refresh will offer again.
fn entry_keys(conn: &Connection, ids: &[String]) -> AppResult<Vec<(String, String)>> {
    let json = super::json_ids(ids)?.unwrap_or_else(|| "[]".to_string());
    let mut statement = conn
        .prepare(
            "SELECT feed_id, entry_key FROM feed_entries
              WHERE article_id IN (SELECT value FROM json_each(?1))",
        )
        .map_err(db_error)?;
    let rows = statement
        .query_map([json], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(db_error)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(db_error)
}

pub fn vacuum(conn: &Connection) -> AppResult<()> {
    conn.execute_batch("VACUUM").map_err(db_error)
}

/// `VACUUM` writes through the WAL, so without a truncating checkpoint the freed
/// pages would still occupy the side file on disk.
pub fn checkpoint(conn: &Connection) -> AppResult<()> {
    let mode: String = conn
        .query_row("PRAGMA journal_mode", [], |row| row.get(0))
        .map_err(db_error)?;
    if mode.eq_ignore_ascii_case("wal") {
        conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE)")
            .map_err(db_error)?;
    }
    Ok(())
}

fn pragma(conn: &Connection, sql: &'static str) -> AppResult<i64> {
    conn.query_row(sql, [], |row| row.get(0)).map_err(db_error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repo::{self, NewArticle, test_db};

    const NOW: &str = "2026-12-04T00:00:00.000Z";
    const CUTOFF: &str = "2026-11-04T00:00:00.000Z";

    fn article(id: &str, seen: &str) -> NewArticle {
        NewArticle {
            id: id.to_string(),
            url: Some(format!("https://example.com/{id}")),
            canonical_url_hash: Some(id.to_string()),
            title: id.to_string(),
            author: None,
            summary: None,
            image_url: None,
            site_name: None,
            published_at: Some(seen.to_string()),
            first_seen_at: seen.to_string(),
        }
    }

    #[test]
    fn evicts_the_oldest_unstarred_first() {
        let db = test_db();
        db.with_conn(|conn| {
            repo::articles::insert_or_get(conn, &article("new", "2026-03-01T00:00:00Z"))?;
            repo::articles::insert_or_get(conn, &article("old", "2026-01-01T00:00:00Z"))?;
            repo::articles::insert_or_get(conn, &article("star", "2025-12-01T00:00:00Z"))?;
            repo::reading::set_starred(conn, "star", true, "2026-01-02T00:00:00Z")?;

            let ids = oldest_unstarred(conn, 10)?;
            assert_eq!(ids, vec!["old".to_string(), "new".to_string()]);
            Ok(())
        })
        .expect("oldest first");
    }

    #[test]
    fn an_opened_article_goes_before_the_unread_backlog() {
        let db = test_db();
        db.with_conn(|conn| {
            repo::articles::insert_or_get(conn, &article("read", "2026-03-01T00:00:00Z"))?;
            repo::articles::insert_or_get(conn, &article("unread", "2026-01-01T00:00:00Z"))?;
            // Opened today, but published later than the unread one: the place the
            // reader has already been is what the cap reclaims first.
            repo::reading::set_position(conn, "read", 0.4, "2026-03-02T00:00:00Z")?;

            let ids = oldest_unstarred(conn, 10)?;
            assert_eq!(ids, vec!["read".to_string(), "unread".to_string()]);
            Ok(())
        })
        .expect("opened first");
    }

    #[test]
    fn the_longest_unopened_article_goes_first() {
        let db = test_db();
        db.with_conn(|conn| {
            repo::articles::insert_or_get(conn, &article("recently", "2026-03-01T00:00:00Z"))?;
            repo::articles::insert_or_get(conn, &article("long_ago", "2026-03-02T00:00:00Z"))?;
            repo::reading::set_position(conn, "recently", 0.1, "2026-03-03T00:00:00Z")?;
            repo::reading::set_position(conn, "long_ago", 0.1, "2026-02-01T00:00:00Z")?;

            let ids = oldest_unstarred(conn, 10)?;
            assert_eq!(ids, vec!["long_ago".to_string(), "recently".to_string()]);
            Ok(())
        })
        .expect("least recently opened first");
    }

    #[test]
    fn deleting_one_article_takes_its_rows_with_it() {
        let db = test_db();
        db.with_conn(|conn| {
            repo::articles::insert_or_get(conn, &article("a", "2026-01-01T00:00:00Z"))?;
            repo::articles::save_content(conn, "a", "<p>x</p>", "feed", 1, "2026-01-01T00:00:00Z")?;
            repo::reading::set_read(conn, "a", true, "2026-01-01T00:00:00Z")?;

            assert_eq!(delete_articles(conn, &["a".to_string()], NOW, CUTOFF)?, 1);
            assert!(!repo::articles::exists(conn, "a")?);
            Ok(())
        })
        .expect("cascade delete");
    }

    /// One article under two entry keys, so a delete has something to remember.
    fn entry_fixture(conn: &Connection) -> AppResult<()> {
        repo::feeds::insert(
            conn,
            &repo::NewFeed {
                id: "f1".to_string(),
                url: "https://example.com/rss".to_string(),
                url_normalized: "https://example.com/rss".to_string(),
                site_url: None,
                title: "Source".to_string(),
                description: None,
                icon_url: None,
                feed_type: "rss".to_string(),
                created_at: NOW.to_string(),
            },
        )?;
        repo::articles::insert_or_get(conn, &article("a", NOW))?;
        for key in ["g:1", "g:2"] {
            repo::entries::insert(
                conn,
                &repo::NewEntry {
                    id: format!("e-{key}"),
                    feed_id: "f1".to_string(),
                    article_id: "a".to_string(),
                    entry_key: key.to_string(),
                    fetched_at: NOW.to_string(),
                    created_at: NOW.to_string(),
                },
            )?;
        }
        Ok(())
    }

    #[test]
    fn deleting_an_entry_remembers_its_key() {
        let db = test_db();
        db.with_conn(|conn| {
            entry_fixture(conn)?;
            delete_articles(conn, &["a".to_string()], NOW, CUTOFF)?;
            let remembered = repo::evicted::keys_since(conn, "f1", CUTOFF)?;
            assert_eq!(
                remembered,
                std::collections::HashSet::from(["g:1".to_string(), "g:2".to_string()]),
                "every key the cascade took must be remembered"
            );
            Ok(())
        })
        .expect("tombstone on delete");
    }

    #[test]
    fn clearing_an_entry_forgets_its_key() {
        let db = test_db();
        db.with_conn(|conn| {
            entry_fixture(conn)?;
            assert_eq!(clear_articles(conn, &["a".to_string()])?, 1);
            assert!(!repo::articles::exists(conn, "a")?);
            assert!(
                repo::evicted::keys_since(conn, "f1", CUTOFF)?.is_empty(),
                "a clear the reader asked for must not blacklist the feed's window"
            );
            Ok(())
        })
        .expect("no tombstone on clear");
    }

    /// Bodies are stored gzipped, so a fixture that repeats one line shrinks to
    /// almost nothing and frees no page. Each row gets its own hex payload instead:
    /// hex carries four bits per character, so it barely compresses.
    fn body(index: usize) -> String {
        let mut out = String::with_capacity(8 * 1024);
        let mut counter = 0;
        while out.len() < 8 * 1024 {
            out.push_str(&feedora_shared::sha256_hex(&format!("{index}-{counter}")));
            counter += 1;
        }
        out
    }

    #[test]
    fn usage_reports_live_pages_and_a_vacuum_frees_them() {
        let db = test_db();
        db.with_conn(|conn| {
            for index in 0..40 {
                let id = format!("bulk-{index}");
                repo::articles::insert_or_get(conn, &article(&id, "2026-01-01T00:00:00Z"))?;
                repo::articles::save_content(
                    conn,
                    &id,
                    &body(index),
                    "feed",
                    10,
                    "2026-01-01T00:00:00Z",
                )?;
            }
            let before = usage(conn)?;
            let ids: Vec<String> = oldest_unstarred(conn, 100)?;
            delete_articles(conn, &ids, NOW, CUTOFF)?;
            let after = usage(conn)?;
            assert!(after.live_bytes < before.live_bytes, "{before:?} {after:?}");

            vacuum(conn)?;
            let vacuumed = usage(conn)?;
            assert!(
                vacuumed.free_bytes < after.free_bytes,
                "{after:?} {vacuumed:?}"
            );
            Ok(())
        })
        .expect("usage and vacuum");
    }
}
