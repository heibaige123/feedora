//! Cache for extractive summaries.
//!
//! The row is a pure function of (article body, title, algorithm version), so the
//! three hashes travel with it: a mismatch means the cached text describes an older
//! article and must be recomputed rather than shown.

use feedora_shared::AppResult;
use rusqlite::{Connection, OptionalExtension, params};

use super::articles::ArticleSummaryView;
use crate::repo::db_error;

/// Returns the cached summary when it was built from this body, this title and this
/// algorithm version.
pub fn get(
    conn: &Connection,
    article_id: &str,
    content_hash: &str,
    title_hash: &str,
    algorithm: &str,
) -> AppResult<Option<ArticleSummaryView>> {
    let found = conn
        .query_row(
            "SELECT text, sentences, language, sentence_count, summary_sentence_count, algorithm
             FROM article_summaries
             WHERE article_id = ?1 AND content_hash = ?2 AND title_hash = ?3 AND algorithm = ?4",
            params![article_id, content_hash, title_hash, algorithm],
            |row| {
                let sentences: String = row.get(1)?;
                Ok((
                    row.get::<_, String>(0)?,
                    sentences,
                    row.get::<_, String>(2)?,
                    row.get::<_, i32>(3)?,
                    row.get::<_, i32>(4)?,
                    row.get::<_, String>(5)?,
                ))
            },
        )
        .optional()
        .map_err(db_error)?;

    let Some((text, sentences, language, sentence_count, summary_sentence_count, algorithm)) =
        found
    else {
        return Ok(None);
    };
    // A tampered or truncated array must not take the reader down with it.
    let sentences: Vec<String> = serde_json::from_str(&sentences).unwrap_or_default();
    Ok(Some(ArticleSummaryView {
        text,
        sentences,
        language,
        sentence_count,
        summary_sentence_count,
        algorithm,
        processing_time_ms: 0,
    }))
}

pub fn upsert(
    conn: &Connection,
    article_id: &str,
    content_hash: &str,
    title_hash: &str,
    summary: &ArticleSummaryView,
    created_at: &str,
) -> AppResult<()> {
    let sentences = serde_json::to_string(&summary.sentences)
        .map_err(|cause| db_error(rusqlite::Error::ToSqlConversionFailure(cause.into())))?;
    conn.execute(
        "INSERT INTO article_summaries (
           article_id, content_hash, title_hash, algorithm, language, text, sentences,
           sentence_count, summary_sentence_count, processing_time_ms, created_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
         ON CONFLICT(article_id) DO UPDATE SET
           content_hash = excluded.content_hash,
           title_hash = excluded.title_hash,
           algorithm = excluded.algorithm,
           language = excluded.language,
           text = excluded.text,
           sentences = excluded.sentences,
           sentence_count = excluded.sentence_count,
           summary_sentence_count = excluded.summary_sentence_count,
           processing_time_ms = excluded.processing_time_ms,
           created_at = excluded.created_at",
        params![
            article_id,
            content_hash,
            title_hash,
            summary.algorithm,
            summary.language,
            summary.text,
            sentences,
            summary.sentence_count,
            summary.summary_sentence_count,
            summary.processing_time_ms,
            created_at,
        ],
    )
    .map_err(db_error)?;
    Ok(())
}

pub fn delete(conn: &Connection, article_id: &str) -> AppResult<()> {
    conn.execute(
        "DELETE FROM article_summaries WHERE article_id = ?1",
        params![article_id],
    )
    .map_err(db_error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repo::test_db;

    fn view() -> ArticleSummaryView {
        ArticleSummaryView {
            text: "一句话。".to_string(),
            sentences: vec!["一句话。".to_string()],
            language: "zh".to_string(),
            sentence_count: 4,
            summary_sentence_count: 1,
            algorithm: "textrank-v1".to_string(),
            processing_time_ms: 7,
        }
    }

    #[test]
    fn round_trips_a_summary() {
        let db = test_db();
        db.with_conn(|conn| {
            conn.execute(
                "INSERT INTO articles (id, title, first_seen_at, updated_at) VALUES ('a1', 'Title', '2026-12-01', '2026-12-01')",
                [],
            )
            .map_err(db_error)?;
            assert_eq!(get(conn, "a1", "c", "t", "textrank-v1")?, None);
            upsert(conn, "a1", "c", "t", &view(), "2026-12-01")?;
            let cached = get(conn, "a1", "c", "t", "textrank-v1")?;
            assert_eq!(cached.map(|item| item.sentences), Some(vec!["一句话。".to_string()]));
            Ok(())
        })
        .expect("summary round trip");
    }

    #[test]
    fn a_changed_body_or_title_misses_the_cache() {
        let db = test_db();
        db.with_conn(|conn| {
            conn.execute(
                "INSERT INTO articles (id, title, first_seen_at, updated_at) VALUES ('a1', 'Title', '2026-12-01', '2026-12-01')",
                [],
            )
            .map_err(db_error)?;
            upsert(conn, "a1", "c1", "t1", &view(), "2026-12-01")?;
            assert!(get(conn, "a1", "c2", "t1", "textrank-v1")?.is_none());
            assert!(get(conn, "a1", "c1", "t2", "textrank-v1")?.is_none());
            assert!(get(conn, "a1", "c1", "t1", "textrank-v2")?.is_none());
            Ok(())
        })
        .expect("cache invalidation");
    }

    #[test]
    fn deleting_an_article_drops_its_summary() {
        let db = test_db();
        db.with_conn(|conn| {
            conn.execute(
                "INSERT INTO articles (id, title, first_seen_at, updated_at) VALUES ('a1', 'Title', '2026-12-01', '2026-12-01')",
                [],
            )
            .map_err(db_error)?;
            upsert(conn, "a1", "c", "t", &view(), "2026-12-01")?;
            conn.execute("DELETE FROM articles WHERE id = 'a1'", [])
                .map_err(db_error)?;
            assert!(get(conn, "a1", "c", "t", "textrank-v1")?.is_none());
            Ok(())
        })
        .expect("cascade");
    }

    #[test]
    fn a_broken_sentence_array_reads_as_empty() {
        let db = test_db();
        db.with_conn(|conn| {
            conn.execute(
                "INSERT INTO articles (id, title, first_seen_at, updated_at) VALUES ('a1', 'Title', '2026-12-01', '2026-12-01')",
                [],
            )
            .map_err(db_error)?;
            conn.execute(
                "INSERT INTO article_summaries (article_id, content_hash, title_hash, algorithm,
                   language, text, sentences, sentence_count, summary_sentence_count,
                   processing_time_ms, created_at)
                 VALUES ('a1', 'c', 't', 'textrank-v1', 'zh', 'x', 'not json', 1, 1, 0, '2026-12-01')",
                [],
            )
            .map_err(db_error)?;
            let cached = get(conn, "a1", "c", "t", "textrank-v1")?;
            assert_eq!(cached.map(|item| item.sentences.len()), Some(0));
            Ok(())
        })
        .expect("broken json");
    }
}
