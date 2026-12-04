#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;

use feedora_core::Core;
use feedora_db::Database;
use feedora_db::repo;
use feedora_db::repo::summaries;

const BODY: &str = "<p>本地优先的阅读器把数据留在磁盘上，不依赖任何云端服务。</p>\
<p>摘要功能同样如此，它在应用进程里完成，不联网也不需要模型文件。</p>\
<p>TextRank 把每一句话当作图的节点，句子之间的相似度决定边的权重。</p>\
<p>随后用 PageRank 迭代，让与更多句子相连的句子获得更高的排名。</p>\
<p>最终的摘要由排名最高的几句话组成，并且保持原文顺序。</p>";

fn setup() -> Core {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    db.with_conn(|conn| {
        repo::articles::insert_or_get(
            conn,
            &repo::NewArticle {
                id: "a1".to_string(),
                url: Some("https://example.com/1".to_string()),
                canonical_url_hash: None,
                title: "本地摘要算法".to_string(),
                author: None,
                summary: None,
                image_url: None,
                site_name: None,
                published_at: None,
                first_seen_at: "2026-12-01T00:00:00.000Z".to_string(),
            },
        )?;
        repo::articles::save_content(conn, "a1", BODY, "feed", 120, "2026-12-01T00:00:00.000Z")?;
        Ok(())
    })
    .expect("seed article");
    Core::new(Arc::new(db)).expect("core")
}

#[test]
fn article_get_attaches_a_cached_digest() {
    let core = setup();

    let first = core.get_article("a1", true).expect("detail");
    let digest = first.digest.expect("digest");
    assert!(!digest.sentences.is_empty());
    assert_eq!(digest.algorithm, feedora_summary::ALGORITHM);
    assert!(digest.processing_time_ms >= 0);

    let second = core.get_article("a1", true).expect("detail");
    let cached = second.digest.expect("digest");
    assert_eq!(cached.text, digest.text);
    assert_eq!(cached.processing_time_ms, 0, "the cache answered");
}

#[test]
fn article_get_without_the_flag_costs_nothing() {
    let core = setup();

    let detail = core.get_article("a1", false).expect("detail");
    assert!(detail.digest.is_none());
    core.db()
        .with_conn(|conn| {
            assert!(summaries::get(conn, "a1", "x", "y", "textrank-v1")?.is_none());
            Ok(())
        })
        .expect("no cache row");
}

#[test]
fn regenerating_replaces_the_cached_row() {
    let core = setup();

    let first = core
        .get_article("a1", true)
        .expect("detail")
        .digest
        .expect("digest");
    let fresh = core.regenerate_summary("a1").expect("regenerate");
    assert_eq!(fresh.text, first.text);
    assert!(fresh.processing_time_ms >= 0);
}

#[test]
fn regenerating_an_article_without_a_body_fails_cleanly() {
    let core = setup();
    core.db()
        .with_conn(|conn| repo::articles::insert_or_get(conn, &empty_article()))
        .expect("second article");

    let error = core.regenerate_summary("a2").expect_err("no body");
    assert_eq!(error.code, feedora_shared::AppErrorCode::InvalidInput);
}

fn empty_article() -> repo::NewArticle {
    repo::NewArticle {
        id: "a2".to_string(),
        url: None,
        canonical_url_hash: None,
        title: "No body".to_string(),
        author: None,
        summary: Some("Only a feed excerpt".to_string()),
        image_url: None,
        site_name: None,
        published_at: None,
        first_seen_at: "2026-12-01T00:00:00.000Z".to_string(),
    }
}

#[test]
fn the_batch_form_reports_every_requested_id() {
    let core = setup();
    let ids = vec!["a1".to_string(), "missing".to_string()];
    let entries = core.summarize_many(&ids).expect("batch");
    assert_eq!(entries.len(), 2);
    assert_eq!(entries[0].article_id, "a1");
    assert!(entries[0].summary.is_some());
    assert!(entries[1].summary.is_none());
}
