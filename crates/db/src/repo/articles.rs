use feedora_shared::AppResult;
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

use super::db_error;

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ArticleRow {
    pub id: String,
    pub url: Option<String>,
    pub title: String,
    pub author: Option<String>,
    pub summary: Option<String>,
    pub image_url: Option<String>,
    pub site_name: Option<String>,
    pub published_at: Option<String>,
    pub first_seen_at: String,
    pub is_read: bool,
    pub is_starred: bool,
    pub feed_id: Option<String>,
    pub feed_title: Option<String>,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ArticleDetail {
    #[serde(flatten)]
    pub article: ArticleRow,
    pub content_html: Option<String>,
    pub content_source: Option<String>,
    pub word_count: Option<i32>,
}

pub struct NewArticle {
    pub id: String,
    pub url: Option<String>,
    pub canonical_url_hash: Option<String>,
    pub title: String,
    pub author: Option<String>,
    pub summary: Option<String>,
    pub image_url: Option<String>,
    pub site_name: Option<String>,
    pub published_at: Option<String>,
    pub first_seen_at: String,
}

#[derive(Debug, Clone, Default)]
pub struct ListFilter {
    pub unread_only: bool,
    pub starred_only: bool,
    pub feed_id: Option<String>,
    pub category_id: Option<String>,
    pub tag_id: Option<String>,
    pub ungrouped_only: bool,
    pub limit: i64,
    pub offset: i64,
}

const SELECT: &str = "SELECT a.id, a.url, a.title, a.author, a.summary, a.image_url, a.site_name,
        a.published_at, a.first_seen_at,
        COALESCE(rs.is_read, 0), COALESCE(rs.is_starred, 0),
        (SELECT fe1.feed_id FROM feed_entries fe1
          WHERE fe1.article_id = a.id ORDER BY fe1.feed_id LIMIT 1) AS feed_id,
        (SELECT f1.title FROM feed_entries fe2 JOIN feeds f1 ON f1.id = fe2.feed_id
          WHERE fe2.article_id = a.id ORDER BY fe2.feed_id LIMIT 1) AS feed_title
    FROM articles a
    LEFT JOIN reading_states rs ON rs.article_id = a.id";

pub fn insert_or_get(conn: &Connection, article: &NewArticle) -> AppResult<String> {
    if let Some(existing) = find_id_by_hash(conn, article.canonical_url_hash.as_deref())? {
        return Ok(existing);
    }

    conn.execute(
        "INSERT OR IGNORE INTO articles
             (id, url, canonical_url_hash, title, author, summary, image_url, site_name,
              published_at, first_seen_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)",
        params![
            article.id,
            article.url,
            article.canonical_url_hash,
            article.title,
            article.author,
            article.summary,
            article.image_url,
            article.site_name,
            article.published_at,
            article.first_seen_at,
        ],
    )
    .map_err(db_error)?;

    if let Some(existing) = find_id_by_hash(conn, article.canonical_url_hash.as_deref())? {
        return Ok(existing);
    }
    Ok(article.id.clone())
}

fn find_id_by_hash(conn: &Connection, hash: Option<&str>) -> AppResult<Option<String>> {
    let Some(hash) = hash else {
        return Ok(None);
    };
    conn.query_row(
        "SELECT id FROM articles WHERE canonical_url_hash = ?1",
        params![hash],
        |row| row.get(0),
    )
    .optional()
    .map_err(db_error)
}

pub fn list(conn: &Connection, filter: &ListFilter) -> AppResult<Vec<ArticleRow>> {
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
                  WHERE fe5.article_id = a.id AND l5.tag_id = ?7))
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
                filter.tag_id,
                i64::from(filter.ungrouped_only),
            ],
            map_row,
        )
        .map_err(db_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error)?;
    Ok(rows)
}

pub fn prune_orphans(conn: &Connection) -> AppResult<usize> {
    conn.execute(
        "DELETE FROM articles
          WHERE NOT EXISTS (SELECT 1 FROM feed_entries fe WHERE fe.article_id = articles.id)",
        [],
    )
    .map_err(db_error)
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
            })
        })
        .optional()
        .map_err(db_error)?;

    let Some(mut detail) = found else {
        return Ok(None);
    };

    let content = conn
        .query_row(
            "SELECT html, source, word_count FROM article_contents WHERE article_id = ?1",
            params![id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, Option<i32>>(2)?,
                ))
            },
        )
        .optional()
        .map_err(db_error)?;

    if let Some((html, source, word_count)) = content {
        detail.content_html = Some(html);
        detail.content_source = Some(source);
        detail.word_count = word_count;
    }
    Ok(Some(detail))
}

pub fn save_content(
    conn: &Connection,
    article_id: &str,
    html: &str,
    source: &str,
    word_count: i32,
    now: &str,
) -> AppResult<()> {
    conn.execute(
        "INSERT INTO article_contents (article_id, format, html, source, word_count, updated_at)
         VALUES (?1, 'html', ?2, ?3, ?4, ?5)
         ON CONFLICT(article_id) DO UPDATE SET
             html = excluded.html,
             source = excluded.source,
             word_count = excluded.word_count,
             updated_at = excluded.updated_at",
        params![article_id, html, source, word_count, now],
    )
    .map_err(db_error)?;
    Ok(())
}

pub fn has_extracted_content(conn: &Connection, article_id: &str) -> AppResult<bool> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM article_contents WHERE article_id = ?1 AND source = 'readability')",
        params![article_id],
        |row| row.get(0),
    )
    .map_err(db_error)
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Counts {
    pub unread: i32,
    pub starred: i32,
    pub total: i32,
    pub per_feed: Vec<FeedCount>,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct FeedCount {
    pub feed_id: String,
    pub unread: i32,
}

pub fn counts(conn: &Connection) -> AppResult<Counts> {
    let total: i32 = conn
        .query_row("SELECT count(*) FROM articles", [], |row| row.get(0))
        .map_err(db_error)?;
    let unread: i32 = conn
        .query_row(
            "SELECT count(*) FROM articles a
             WHERE NOT EXISTS (SELECT 1 FROM reading_states rs
                                WHERE rs.article_id = a.id AND rs.is_read = 1)",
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

    let mut statement = conn
        .prepare(
            "SELECT fe.feed_id, count(DISTINCT a.id)
             FROM articles a
             JOIN feed_entries fe ON fe.article_id = a.id
             WHERE NOT EXISTS (SELECT 1 FROM reading_states rs
                                WHERE rs.article_id = a.id AND rs.is_read = 1)
             GROUP BY fe.feed_id",
        )
        .map_err(db_error)?;
    let per_feed = statement
        .query_map([], |row| {
            Ok(FeedCount {
                feed_id: row.get(0)?,
                unread: row.get(1)?,
            })
        })
        .map_err(db_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error)?;

    Ok(Counts {
        unread,
        starred,
        total,
        per_feed,
    })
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repo::entries::{self, NewEntry};
    use crate::repo::feeds::{self, NewFeed};
    use crate::repo::test_db;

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

    fn entry(id: &str, feed_id: &str, article_id: &str) -> NewEntry {
        NewEntry {
            id: id.to_string(),
            feed_id: feed_id.to_string(),
            article_id: article_id.to_string(),
            entry_key: id.to_string(),
            guid: None,
            url: None,
            title: "Title".to_string(),
            summary: None,
            author: None,
            published_at: None,
            fetched_at: NOW.to_string(),
            created_at: NOW.to_string(),
        }
    }

    fn article(id: &str) -> NewArticle {
        NewArticle {
            id: id.to_string(),
            url: Some(format!("https://e.com/{id}")),
            canonical_url_hash: Some(format!("hash-{id}")),
            title: "Title".to_string(),
            author: None,
            summary: None,
            image_url: None,
            site_name: None,
            published_at: None,
            first_seen_at: "2026-12-01T00:00:00.000Z".to_string(),
        }
    }

    #[test]
    fn prune_orphans_drops_only_unreferenced_articles() {
        let db = test_db();
        db.with_conn(|conn| {
            feeds::insert(conn, &feed("f1"))?;
            feeds::insert(conn, &feed("f2"))?;
            let shared = insert_or_get(conn, &article("a1"))?;
            let only_f1 = insert_or_get(conn, &article("a2"))?;
            entries::insert(conn, &entry("e1", "f1", &shared))?;
            entries::insert(conn, &entry("e2", "f2", &shared))?;
            entries::insert(conn, &entry("e3", "f1", &only_f1))?;

            feeds::delete(conn, "f1")?;
            assert_eq!(
                prune_orphans(conn)?,
                1,
                "only the article referenced by f1 should be pruned"
            );
            assert!(
                exists(conn, &shared)?,
                "another feed still references it, so keep it"
            );
            assert!(!exists(conn, &only_f1)?);
            Ok(())
        })
        .expect("repository operation");
    }

    #[test]
    fn detects_extracted_content_only_for_readability_rows() {
        let db = test_db();
        db.with_conn(|conn| {
            let id = insert_or_get(conn, &article("a1"))?;
            assert!(!has_extracted_content(conn, &id)?);

            save_content(
                conn,
                &id,
                "<p>snippet</p>",
                "feed",
                1,
                "2026-12-01T00:00:00.000Z",
            )?;
            assert!(!has_extracted_content(conn, &id)?);

            save_content(
                conn,
                &id,
                "<p>body</p>",
                "readability",
                1,
                "2026-12-01T00:00:00.000Z",
            )?;
            assert!(has_extracted_content(conn, &id)?);
            Ok(())
        })
        .expect("repository operation");
    }
}
