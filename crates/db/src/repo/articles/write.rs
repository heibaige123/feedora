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
