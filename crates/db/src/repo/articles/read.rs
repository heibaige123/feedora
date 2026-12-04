use feedora_shared::AppResult;
use rusqlite::{Connection, OptionalExtension, params};

use super::{ArticleDetail, ArticleRow, Counts, FeedCount, ListFilter};
use crate::repo::{db_error, json_ids};

const SELECT: &str = "SELECT a.id, a.url, a.title, a.author, a.summary, a.image_url, a.site_name,
        a.published_at, a.first_seen_at,
        COALESCE(rs.is_read, 0), COALESCE(rs.is_starred, 0),
        (SELECT fe1.feed_id FROM feed_entries fe1
          WHERE fe1.article_id = a.id ORDER BY fe1.feed_id LIMIT 1) AS feed_id,
        (SELECT f1.title FROM feed_entries fe2 JOIN feeds f1 ON f1.id = fe2.feed_id
          WHERE fe2.article_id = a.id ORDER BY fe2.feed_id LIMIT 1) AS feed_title,
        COALESCE(rs.scroll_ratio, 0)
    FROM articles a
    LEFT JOIN reading_states rs ON rs.article_id = a.id";

pub fn list(conn: &Connection, filter: &ListFilter) -> AppResult<Vec<ArticleRow>> {
    let tag_ids = json_ids(&filter.tag_ids)?;
    let sql = format!(
        "{SELECT}
         WHERE (?1 = 0 OR rs.is_read IS NULL OR rs.is_read = 0)
           AND (?2 = 0 OR rs.is_starred = 1)
           AND (?3 IS NULL OR EXISTS (
                 SELECT 1 FROM feed_entries fe3 WHERE fe3.article_id = a.id AND fe3.feed_id = ?3))
           AND (?6 IS NULL OR EXISTS (
                 SELECT 1 FROM feed_entries fe4 JOIN feeds f4 ON f4.id = fe4.feed_id
                  WHERE fe4.article_id = a.id AND f4.category_id = ?6))
           AND (?7 IS NULL OR EXISTS (
                 SELECT 1 FROM feed_entries fe5
                  JOIN feed_tag_links l5 ON l5.feed_id = fe5.feed_id
                  WHERE fe5.article_id = a.id
                    AND l5.tag_id IN (SELECT value FROM json_each(?7))))
           AND (?8 = 0 OR EXISTS (
                 SELECT 1 FROM feed_entries fe6 JOIN feeds f6 ON f6.id = fe6.feed_id
                  WHERE fe6.article_id = a.id AND f6.category_id IS NULL))
         ORDER BY COALESCE(a.published_at, a.first_seen_at) DESC, a.id DESC
         LIMIT ?4 OFFSET ?5"
    );
    let mut statement = conn.prepare(&sql).map_err(db_error)?;
    let rows = statement
        .query_map(
            params![
                i64::from(filter.unread_only),
                i64::from(filter.starred_only),
                filter.feed_id,
                filter.limit,
                filter.offset,
                filter.category_id,
                tag_ids,
                i64::from(filter.ungrouped_only),
            ],
            map_row,
        )
        .map_err(db_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error)?;
    Ok(rows)
}

pub fn exists(conn: &Connection, id: &str) -> AppResult<bool> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM articles WHERE id = ?1)",
        params![id],
        |row| row.get(0),
    )
    .map_err(db_error)
}

pub fn get(conn: &Connection, id: &str) -> AppResult<Option<ArticleDetail>> {
    let sql = format!(
        "{SELECT}
         WHERE a.id = ?1"
    );
    let found = conn
        .query_row(&sql, params![id], |row| {
            Ok(ArticleDetail {
                article: map_row(row)?,
                content_html: None,
                content_source: None,
                word_count: None,
                digest: None,
                body_pending: false,
                excerpt_only: false,
                scroll_ratio: row.get(13)?,
            })
        })
        .optional()
        .map_err(db_error)?;

    let Some(mut detail) = found else {
        return Ok(None);
    };

    let content = conn
        .query_row(
            "SELECT body, encoding, source, word_count FROM article_contents WHERE article_id = ?1",
            params![id],
            |row| {
                Ok((
                    row.get::<_, Vec<u8>>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, Option<i32>>(3)?,
                ))
            },
        )
        .optional()
        .map_err(db_error)?;

    if let Some((body, encoding, source, word_count)) = content {
        detail.content_html = Some(crate::content::decode(&body, &encoding)?);
        detail.content_source = Some(source);
        detail.word_count = word_count;
    }
    Ok(Some(detail))
}

pub fn counts(conn: &Connection) -> AppResult<Counts> {
    let total: i32 = conn
        .query_row("SELECT count(*) FROM articles", [], |row| row.get(0))
        .map_err(db_error)?;
    let unread: i32 = conn
        .query_row(
            "SELECT count(*) FROM articles a
             LEFT JOIN reading_states rs ON rs.article_id = a.id
             WHERE COALESCE(rs.is_read, 0) = 0",
            [],
            |row| row.get(0),
        )
        .map_err(db_error)?;
    let starred: i32 = conn
        .query_row(
            "SELECT count(*) FROM reading_states WHERE is_starred = 1",
            [],
            |row| row.get(0),
        )
        .map_err(db_error)?;

    Ok(Counts {
        unread,
        starred,
        total,
    })
}

pub fn per_feed_unread(conn: &Connection) -> AppResult<Vec<FeedCount>> {
    let mut statement = conn
        .prepare(
            "SELECT fe.feed_id, count(DISTINCT fe.article_id)
             FROM feed_entries fe
             LEFT JOIN reading_states rs ON rs.article_id = fe.article_id
             WHERE COALESCE(rs.is_read, 0) = 0
             GROUP BY fe.feed_id",
        )
        .map_err(db_error)?;
    let rows = statement
        .query_map([], |row| {
            Ok(FeedCount {
                feed_id: row.get(0)?,
                unread: row.get(1)?,
            })
        })
        .map_err(db_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error)?;
    Ok(rows)
}

/// The unread count of one feed, for the callers that answer for a single feed. The
/// list-wide version groups every feed; asking it to describe one made a one-feed
/// reply cost the whole library.
pub fn unread_in_feed(conn: &Connection, feed_id: &str) -> AppResult<i32> {
    conn.query_row(
        "SELECT count(DISTINCT fe.article_id)
           FROM feed_entries fe
           LEFT JOIN reading_states rs ON rs.article_id = fe.article_id
          WHERE fe.feed_id = ?1 AND COALESCE(rs.is_read, 0) = 0",
        params![feed_id],
        |row| row.get(0),
    )
    .map_err(db_error)
}

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ArticleRow> {
    Ok(ArticleRow {
        id: row.get(0)?,
        url: row.get(1)?,
        title: row.get(2)?,
        author: row.get(3)?,
        summary: row.get(4)?,
        image_url: row.get(5)?,
        site_name: row.get(6)?,
        published_at: row.get(7)?,
        first_seen_at: row.get(8)?,
        is_read: row.get::<_, i64>(9)? != 0,
        is_starred: row.get::<_, i64>(10)? != 0,
        feed_id: row.get(11)?,
        feed_title: row.get(12)?,
    })
}
