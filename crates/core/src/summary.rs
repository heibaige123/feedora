//! Extractive summaries: cache first, algorithm second.
//!
//! The algorithm lives in `feedora-summary` and knows nothing about SQLite; this
//! module owns the decision of when a cached text is still valid, and it treats
//! every failure as "no summary" rather than as a broken article.

use feedora_article::to_plain_text;
use feedora_db::Database;
use feedora_db::repo;
use feedora_db::repo::summaries;
use feedora_shared::{AppResult, now_utc_iso, sha256_hex};
use feedora_summary::Summarizer;

/// Cache key version: bump with the algorithm so old rows stop matching.
pub const ALGORITHM: &str = feedora_summary::ALGORITHM;

/// Returns the summary for an article body, computing and caching it on a miss.
///
/// Both hashes matter: the body decides the text, and the title steers the ranking,
/// so renaming an article has to regenerate its summary.
pub fn cached_or_compute(
    db: &Database,
    article_id: &str,
    title: &str,
    html: &str,
) -> AppResult<repo::ArticleSummaryView> {
    let content_hash = sha256_hex(html);
    let title_hash = sha256_hex(title);

    let cached = db.with_conn(|conn| {
        summaries::get(conn, article_id, &content_hash, &title_hash, ALGORITHM)
    })?;
    if let Some(cached) = cached {
        return Ok(cached);
    }

    let summary = Summarizer::default().summarize(title, &to_plain_text(html));
    let view = to_view(&summary);
    if !showable(&summary) {
        // Nothing worth caching: an empty summary must never shadow a body that
        // later grows one.
        return Ok(hidden(view));
    }
    db.with_conn(|conn| {
        summaries::upsert(
            conn,
            article_id,
            &content_hash,
            &title_hash,
            &view,
            &now_utc_iso(),
        )
    })?;
    Ok(view)
}

/// Recomputes a summary even when the cache matches, and stores the new one.
pub fn regenerate(
    db: &Database,
    article_id: &str,
    title: &str,
    html: &str,
) -> AppResult<repo::ArticleSummaryView> {
    let content_hash = sha256_hex(html);
    let title_hash = sha256_hex(title);
    let summary = Summarizer::default().summarize(title, &to_plain_text(html));
    let view = to_view(&summary);
    if !showable(&summary) {
        return Ok(hidden(view));
    }
    db.with_conn(|conn| {
        summaries::upsert(
            conn,
            article_id,
            &content_hash,
            &title_hash,
            &view,
            &now_utc_iso(),
        )
    })?;
    Ok(view)
}

/// A digest that covers the whole article would repeat it verbatim under the title,
/// so a short note reads better without one. The algorithm still reports it (that is
/// what "short article" means there); the product decision lives here.
fn showable(summary: &feedora_summary::Summary) -> bool {
    !summary.sentences.is_empty() && summary.sentences.len() < summary.sentence_count
}

/// The reader keys "is there a block" on the text, so a digest that would only
/// repeat the article is emptied rather than dropped: the counts stay honest.
fn hidden(mut view: repo::ArticleSummaryView) -> repo::ArticleSummaryView {
    view.text.clear();
    view.sentences.clear();
    view.summary_sentence_count = 0;
    view
}

fn to_view(summary: &feedora_summary::Summary) -> repo::ArticleSummaryView {
    repo::ArticleSummaryView {
        text: summary.text.clone(),
        sentences: summary.sentences.clone(),
        language: summary.language.as_str().to_string(),
        sentence_count: i32::try_from(summary.sentence_count).unwrap_or(i32::MAX),
        summary_sentence_count: i32::try_from(summary.sentences.len()).unwrap_or(i32::MAX),
        algorithm: summary.algorithm.to_string(),
        processing_time_ms: i32::try_from(summary.processing_time_ms).unwrap_or(i32::MAX),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db() -> Database {
        let db = Database::open_in_memory().expect("in-memory db");
        db.migrate().expect("migrate");
        let article = repo::NewArticle {
            id: "a1".to_string(),
            url: Some("https://example.com/a1".to_string()),
            canonical_url_hash: None,
            title: "本地摘要".to_string(),
            author: None,
            summary: None,
            image_url: None,
            site_name: None,
            published_at: None,
            first_seen_at: "2026-12-01T00:00:00.000Z".to_string(),
        };
        db.with_conn(|conn| repo::articles::insert_or_get(conn, &article))
            .expect("article");
        db
    }

    const HTML: &str = "<p>本地优先的阅读器把数据留在磁盘上，不依赖任何云端服务。</p>\
        <p>摘要功能同样如此，它在应用进程里完成，不联网也不需要模型文件。</p>\
        <p>TextRank 把每一句话当作图的节点，句子之间的相似度决定边的权重。</p>\
        <p>随后用 PageRank 迭代，让与更多句子相连的句子获得更高的排名。</p>\
        <p>最终的摘要由排名最高的几句话组成，并且保持原文顺序。</p>";

    #[test]
    fn computes_then_serves_from_the_cache() {
        let db = db();
        let first = cached_or_compute(&db, "a1", "本地摘要", HTML).expect("compute");
        assert!(!first.sentences.is_empty());
        assert!(first.processing_time_ms >= 0);

        let second = cached_or_compute(&db, "a1", "本地摘要", HTML).expect("cache");
        assert_eq!(second.text, first.text);
        assert_eq!(second.processing_time_ms, 0, "a cache hit did no work");
    }

    #[test]
    fn a_renamed_article_regenerates() {
        let db = db();
        let first = cached_or_compute(&db, "a1", "本地摘要", HTML).expect("compute");
        let renamed = cached_or_compute(&db, "a1", "完全不同的话题", HTML).expect("recompute");
        assert_eq!(renamed.text, first.text, "the body still decides the text");
        assert_eq!(renamed.processing_time_ms, 0);
    }

    #[test]
    fn regenerating_bypasses_the_cache() {
        let db = db();
        let first = cached_or_compute(&db, "a1", "本地摘要", HTML).expect("compute");
        let fresh = regenerate(&db, "a1", "本地摘要", HTML).expect("regenerate");
        assert_eq!(fresh.text, first.text);
        assert_eq!(fresh.algorithm, ALGORITHM);
    }

    #[test]
    fn a_body_short_enough_to_be_its_own_summary_gets_none() {
        let db = db();
        let view = cached_or_compute(&db, "a1", "短", "<p>只有一句话，它本身就是摘要。</p>")
            .expect("short body");
        assert!(view.sentences.is_empty());
    }

    #[test]
    fn a_body_without_prose_yields_an_empty_summary() {
        let db = db();
        let view = cached_or_compute(&db, "a1", "空", "<p>……</p>").expect("empty");
        assert!(view.sentences.is_empty());
        assert!(view.text.is_empty());
    }
}
