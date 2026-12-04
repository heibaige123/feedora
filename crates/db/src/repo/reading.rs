use feedora_shared::AppResult;
use rusqlite::{Connection, params};

use super::{db_error, json_ids};

pub fn set_read(conn: &Connection, article_id: &str, is_read: bool, now: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO reading_states (article_id, is_read, read_at, updated_at)
         VALUES (?1, ?2, CASE WHEN ?2 = 1 THEN ?3 END, ?3)
         ON CONFLICT(article_id) DO UPDATE SET
             is_read = excluded.is_read,
             read_at = CASE WHEN excluded.is_read = 1 THEN excluded.updated_at ELSE NULL END,
             updated_at = excluded.updated_at",
        params![article_id, i64::from(is_read), now],
    )
    .map_err(db_error)?;
    Ok(())
}

pub fn set_starred(conn: &Connection, article_id: &str, starred: bool, now: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO reading_states (article_id, is_starred, starred_at, updated_at)
         VALUES (?1, ?2, CASE WHEN ?2 = 1 THEN ?3 END, ?3)
         ON CONFLICT(article_id) DO UPDATE SET
             is_starred = excluded.is_starred,
             starred_at = CASE WHEN excluded.is_starred = 1 THEN excluded.updated_at ELSE NULL END,
             updated_at = excluded.updated_at",
        params![article_id, i64::from(starred), now],
    )
    .map_err(db_error)?;
    Ok(())
}

/// Where the reader stopped, and that this is a fresh open of the article.
///
/// Both in one statement on purpose: the ratio alone cannot say whether the reader
/// was here today (a restored position is saved with the ratio it found), so the
/// timestamp is what eviction sorts on and the ratio is what the reader resumes.
/// The value is clamped rather than rejected — a scroll that overshot by a pixel is
/// not an error the UI could do anything about.
pub fn set_position(conn: &Connection, article_id: &str, ratio: f64, now: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO reading_states (article_id, last_opened_at, scroll_ratio, updated_at)
         VALUES (?1, ?2, ?3, ?2)
         ON CONFLICT(article_id) DO UPDATE SET
             last_opened_at = excluded.last_opened_at,
             scroll_ratio = excluded.scroll_ratio,
             updated_at = excluded.updated_at",
        params![article_id, now, ratio.clamp(0.0, 1.0)],
    )
    .map_err(db_error)?;
    Ok(())
}

#[derive(Debug, Clone, Default)]
pub struct MarkAllScope<'a> {
    pub feed_id: Option<&'a str>,
    pub category_id: Option<&'a str>,
    pub tag_ids: &'a [String],
}

impl MarkAllScope<'_> {
    fn is_all(&self) -> bool {
        self.feed_id.is_none() && self.category_id.is_none() && self.tag_ids.is_empty()
    }
}

pub fn mark_all_read(conn: &Connection, scope: MarkAllScope<'_>, now: &str) -> AppResult<usize> {
    let tag_ids = json_ids(scope.tag_ids)?;
    let changed = conn
        .execute(
            "INSERT INTO reading_states (article_id, is_read, read_at, updated_at)
             SELECT a.id, 1, ?4, ?4
             FROM articles a
             WHERE ?5 = 1
                OR (?1 IS NOT NULL AND EXISTS (
                      SELECT 1 FROM feed_entries fe1
                       WHERE fe1.article_id = a.id AND fe1.feed_id = ?1))
                OR (?2 IS NOT NULL AND EXISTS (
                      SELECT 1 FROM feed_entries fe2 JOIN feeds f2 ON f2.id = fe2.feed_id
                       WHERE fe2.article_id = a.id AND f2.category_id = ?2))
                OR (?3 IS NOT NULL AND EXISTS (
                      SELECT 1 FROM feed_entries fe3
                        JOIN feed_tag_links l3 ON l3.feed_id = fe3.feed_id
                       WHERE fe3.article_id = a.id
                         AND l3.tag_id IN (SELECT value FROM json_each(?3))))
             ON CONFLICT(article_id) DO UPDATE SET
                 is_read = 1,
                 read_at = COALESCE(reading_states.read_at, excluded.read_at),
                 updated_at = excluded.updated_at
             WHERE reading_states.is_read = 0",
            params![
                scope.feed_id,
                scope.category_id,
                tag_ids,
                now,
                i64::from(scope.is_all()),
            ],
        )
        .map_err(db_error)?;
    Ok(changed)
}

#[cfg(test)]
mod tests {
    use rusqlite::OptionalExtension;

    use super::*;
    use crate::repo::{NewArticle, test_db};

    fn seed_articles(db: &crate::Database) {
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
            for (id, hash) in [("a1", "h1"), ("a2", "h2")] {
                crate::repo::articles::insert_or_get(
                    conn,
                    &NewArticle {
                        id: id.into(),
                        url: None,
                        canonical_url_hash: Some(hash.into()),
                        title: id.into(),
                        author: None,
                        summary: None,
                        image_url: None,
                        site_name: None,
                        published_at: None,
                        first_seen_at: "2026-11-30T00:00:00.000Z".into(),
                    },
                )?;
                crate::repo::entries::insert(
                    conn,
                    &crate::repo::NewEntry {
                        id: format!("e-{id}"),
                        feed_id: "f1".into(),
                        article_id: id.into(),
                        entry_key: format!("g:{id}"),
                        fetched_at: "2026-11-30T00:00:00.000Z".into(),
                        created_at: "2026-11-30T00:00:00.000Z".into(),
                    },
                )?;
            }
            Ok(())
        })
        .expect("seed");
    }

    #[test]
    fn read_and_star_are_independent() {
        let db = test_db();
        seed_articles(&db);
        db.with_conn(|conn| {
            set_read(conn, "a1", true, "2026-11-30T01:00:00.000Z")?;
            set_starred(conn, "a1", true, "2026-11-30T01:00:00.000Z")?;
            let counts = crate::repo::articles::counts(conn)?;
            assert_eq!(counts.unread, 1, "only a2 remains unread");
            assert_eq!(counts.starred, 1);

            set_read(conn, "a1", false, "2026-11-30T02:00:00.000Z")?;
            assert_eq!(crate::repo::articles::counts(conn)?.unread, 2);
            assert_eq!(crate::repo::articles::counts(conn)?.starred, 1);
            Ok(())
        })
        .expect("repository operation");
    }

    #[test]
    fn a_position_survives_and_keeps_the_read_flag() {
        let db = test_db();
        seed_articles(&db);
        db.with_conn(|conn| {
            set_read(conn, "a1", true, "2026-11-30T01:00:00.000Z")?;
            set_position(conn, "a1", 0.42, "2026-11-30T02:00:00.000Z")?;

            let detail = crate::repo::articles::get(conn, "a1")?.expect("article");
            assert!((detail.scroll_ratio - 0.42).abs() < f64::EPSILON);
            assert!(
                detail.article.is_read,
                "the position write is not a read reset"
            );
            assert_eq!(
                crate::repo::articles::counts(conn)?.unread,
                1,
                "a2 is still unread"
            );
            Ok(())
        })
        .expect("position round trip");
    }

    #[test]
    fn a_position_is_clamped_to_the_body() {
        let db = test_db();
        seed_articles(&db);
        db.with_conn(|conn| {
            set_position(conn, "a1", 4.5, "2026-11-30T01:00:00.000Z")?;
            set_position(conn, "a2", -1.0, "2026-11-30T01:00:00.000Z")?;
            let over = crate::repo::articles::get(conn, "a1")?.expect("article");
            let under = crate::repo::articles::get(conn, "a2")?.expect("article");
            assert!((over.scroll_ratio - 1.0).abs() < f64::EPSILON);
            assert!(under.scroll_ratio.abs() < f64::EPSILON);
            Ok(())
        })
        .expect("clamped");
    }

    #[test]
    fn an_article_that_predates_the_column_opens_at_the_top() {
        let db = test_db();
        seed_articles(&db);
        db.with_conn(|conn| {
            set_read(conn, "a1", true, "2026-11-30T01:00:00.000Z")?;
            let detail = crate::repo::articles::get(conn, "a1")?.expect("article");
            assert!(detail.scroll_ratio.abs() < f64::EPSILON);
            Ok(())
        })
        .expect("default position");
    }

    #[test]
    fn per_feed_unread_agrees_with_the_scalar_count() {
        let db = test_db();
        seed_articles(&db);
        db.with_conn(|conn| {
            set_read(conn, "a1", true, "2026-11-30T01:00:00.000Z")?;
            let counts = crate::repo::articles::counts(conn)?;
            let per_feed = crate::repo::articles::per_feed_unread(conn)?;
            assert_eq!(counts.unread, 1);
            assert_eq!(per_feed.len(), 1, "a fully read feed drops out of the list");
            assert_eq!(per_feed[0].feed_id, "f1");
            assert_eq!(per_feed[0].unread, 1);
            Ok(())
        })
        .expect("repository operation");
    }

    #[test]
    fn mark_all_read_can_be_scoped_to_feed() {
        let db = test_db();
        seed_articles(&db);
        db.with_conn(|conn| {
            let f1 = MarkAllScope {
                feed_id: Some("f1"),
                ..MarkAllScope::default()
            };
            assert_eq!(
                mark_all_read(conn, f1.clone(), "2026-11-30T01:00:00.000Z")?,
                2
            );
            assert_eq!(mark_all_read(conn, f1, "2026-11-30T02:00:00.000Z")?, 0);
            Ok(())
        })
        .expect("repository operation");
    }

    fn seed_scoped(db: &crate::Database) {
        seed_articles(db);
        db.with_conn(|conn| {
            crate::repo::categories::insert(conn, "c1", "Tech", "2026-11-30T00:00:00.000Z")?;
            crate::repo::feeds::insert(
                conn,
                &crate::repo::NewFeed {
                    id: "f2".into(),
                    url: "https://f2.com/rss".into(),
                    url_normalized: "https://f2.com/rss".into(),
                    site_url: None,
                    title: "Source Two".into(),
                    description: None,
                    icon_url: None,
                    feed_type: "rss".into(),
                    created_at: "2026-11-30T00:00:00.000Z".into(),
                },
            )?;
            crate::repo::categories::set_feed_category(
                conn,
                "f2",
                Some("c1"),
                "2026-11-30T00:00:00.000Z",
            )?;
            crate::repo::tags::ensure(conn, "t1", "Rust", "2026-11-30T00:00:00.000Z")?;
            crate::repo::tags::set_feed_tags(
                conn,
                "f1",
                &["t1".to_string()],
                "2026-11-30T00:00:00.000Z",
            )?;
            crate::repo::articles::insert_or_get(
                conn,
                &NewArticle {
                    id: "a3".into(),
                    url: None,
                    canonical_url_hash: Some("h3".into()),
                    title: "a3".into(),
                    author: None,
                    summary: None,
                    image_url: None,
                    site_name: None,
                    published_at: None,
                    first_seen_at: "2026-11-30T00:00:00.000Z".into(),
                },
            )?;
            crate::repo::entries::insert(
                conn,
                &crate::repo::NewEntry {
                    id: "e-a3".into(),
                    feed_id: "f2".into(),
                    article_id: "a3".into(),
                    entry_key: "g:a3".into(),
                    fetched_at: "2026-11-30T00:00:00.000Z".into(),
                    created_at: "2026-11-30T00:00:00.000Z".into(),
                },
            )?;
            Ok(())
        })
        .expect("seed scoped");
    }

    fn unread_of(db: &crate::Database, article_id: &str) -> bool {
        db.with_conn(|conn| {
            let read: Option<i64> = conn
                .query_row(
                    "SELECT is_read FROM reading_states WHERE article_id = ?1",
                    params![article_id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(db_error)?;
            Ok(read.unwrap_or(0) == 0)
        })
        .expect("read state")
    }

    #[test]
    fn mark_all_read_scoped_to_category_leaves_other_feeds_unread() {
        let db = test_db();
        seed_scoped(&db);
        db.with_conn(|conn| {
            let scope = MarkAllScope {
                category_id: Some("c1"),
                ..MarkAllScope::default()
            };
            assert_eq!(mark_all_read(conn, scope, "2026-11-30T01:00:00.000Z")?, 1);
            Ok(())
        })
        .expect("repository operation");
        assert!(unread_of(&db, "a1"), "articles outside c1 must stay unread");
        assert!(!unread_of(&db, "a3"), "articles in c1 should be read");
    }

    #[test]
    fn mark_all_read_scoped_to_tag_leaves_other_feeds_unread() {
        let db = test_db();
        seed_scoped(&db);
        db.with_conn(|conn| {
            let scope = MarkAllScope {
                tag_ids: &["t1".to_string()],
                ..MarkAllScope::default()
            };
            assert_eq!(mark_all_read(conn, scope, "2026-11-30T01:00:00.000Z")?, 2);
            Ok(())
        })
        .expect("repository operation");
        assert!(!unread_of(&db, "a1"));
        assert!(unread_of(&db, "a3"), "feeds without t1 must stay unread");
    }

    #[test]
    fn mark_all_read_without_scope_covers_the_whole_library() {
        let db = test_db();
        seed_scoped(&db);
        db.with_conn(|conn| {
            assert_eq!(
                mark_all_read(conn, MarkAllScope::default(), "2026-11-30T01:00:00.000Z")?,
                3
            );
            Ok(())
        })
        .expect("repository operation");
        assert_eq!(
            db.with_conn(crate::repo::articles::counts)
                .expect("counts")
                .unread,
            0
        );
    }
}
