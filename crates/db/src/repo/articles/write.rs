use feedora_shared::AppResult;
use rusqlite::{Connection, OptionalExtension, params};

use super::NewArticle;
use crate::repo::db_error;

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

pub fn prune_orphans(conn: &Connection) -> AppResult<usize> {
    conn.execute(
        "DELETE FROM articles
          WHERE NOT EXISTS (SELECT 1 FROM feed_entries fe WHERE fe.article_id = articles.id)",
        [],
    )
    .map_err(db_error)
}

pub fn save_content(
    conn: &Connection,
    article_id: &str,
    html: &str,
    source: &str,
    word_count: i32,
    now: &str,
) -> AppResult<()> {
    let (body, encoding) = crate::content::encode(html)?;
    conn.execute(
        "INSERT INTO article_contents (article_id, format, encoding, body, source, word_count, updated_at)
         VALUES (?1, 'html', ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(article_id) DO UPDATE SET
             body = excluded.body,
             encoding = excluded.encoding,
             source = excluded.source,
             word_count = excluded.word_count,
             updated_at = excluded.updated_at",
        params![article_id, encoding, body, source, word_count, now],
    )
    .map_err(db_error)?;
    Ok(())
}

/// What is already stored for this article, so a refresh can decide whether the text
/// it just parsed is an improvement. `None` means the row has no body at all.
#[derive(Debug, Clone)]
pub struct ContentStats {
    pub source: String,
    pub word_count: Option<i32>,
}

pub fn content_stats(conn: &Connection, article_id: &str) -> AppResult<Option<ContentStats>> {
    conn.query_row(
        "SELECT source, word_count FROM article_contents WHERE article_id = ?1",
        params![article_id],
        |row| {
            Ok(ContentStats {
                source: row.get(0)?,
                word_count: row.get(1)?,
            })
        },
    )
    .optional()
    .map_err(db_error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repo::articles::exists;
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
    fn stored_bodies_are_compressed_and_read_back_verbatim() {
        let db = test_db();
        db.with_conn(|conn| {
            let id = insert_or_get(conn, &article("a1"))?;
            let html = format!("<p>{}</p>", "uncompressed article body. ".repeat(100));
            save_content(conn, &id, &html, "feed", 40, "2026-12-01T00:00:00.000Z")?;

            let (encoding, bytes): (String, Vec<u8>) = conn
                .query_row(
                    "SELECT encoding, body FROM article_contents WHERE article_id = ?1",
                    rusqlite::params![id],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .expect("read the stored body");
            assert_eq!(encoding, "gzip", "bodies are stored compressed");
            assert!(
                bytes.len() < html.len() / 2,
                "expected compression, got {} of {} bytes",
                bytes.len(),
                html.len()
            );

            let detail = crate::repo::articles::get(conn, &id)?.expect("article detail");
            assert_eq!(
                detail.content_html.as_deref(),
                Some(html.as_str()),
                "callers must see the text they stored, not the compressed bytes"
            );
            Ok(())
        })
        .expect("repository operation");
    }

    #[test]
    fn reports_the_body_that_is_already_stored() {
        let db = test_db();
        db.with_conn(|conn| {
            let id = insert_or_get(conn, &article("a1"))?;
            assert!(content_stats(conn, &id)?.is_none());

            save_content(
                conn,
                &id,
                "<p>snippet</p>",
                "feed",
                1,
                "2026-12-01T00:00:00.000Z",
            )?;
            let stats = content_stats(conn, &id)?.expect("stats");
            assert_eq!(stats.source, "feed");
            assert_eq!(stats.word_count, Some(1));

            save_content(
                conn,
                &id,
                "<p>body</p>",
                "readability",
                1,
                "2026-12-01T00:00:00.000Z",
            )?;
            assert_eq!(
                content_stats(conn, &id)?.expect("stats").source,
                "readability"
            );
            Ok(())
        })
        .expect("repository operation");
    }
}
