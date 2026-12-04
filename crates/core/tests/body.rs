#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;

use feedora_core::{BodyFetched, Core};
use feedora_db::Database;
use feedora_db::repo;
use feedora_shared::AppErrorCode;

const WHEN: &str = "2026-12-03T00:00:00.000Z";

fn seed(url: Option<&str>) -> Core {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    db.with_conn(|conn| {
        repo::feeds::insert(
            conn,
            &repo::NewFeed {
                id: "f1".into(),
                url: "https://example.com/feed".into(),
                url_normalized: "https://example.com/feed".into(),
                site_url: None,
                title: "Example".into(),
                description: None,
                icon_url: None,
                feed_type: "rss".into(),
                created_at: WHEN.into(),
            },
        )?;
        let article_id = repo::articles::insert_or_get(
            conn,
            &repo::NewArticle {
                id: "a1".into(),
                url: url.map(str::to_string),
                canonical_url_hash: Some("hash-1".into()),
                title: "Post".into(),
                author: None,
                summary: Some("The feed's own excerpt".into()),
                image_url: None,
                site_name: None,
                published_at: Some(WHEN.into()),
                first_seen_at: WHEN.into(),
            },
        )?;
        repo::entries::insert(
            conn,
            &repo::NewEntry {
                id: "e1".into(),
                feed_id: "f1".into(),
                article_id,
                entry_key: "key-1".into(),
                fetched_at: WHEN.into(),
                created_at: WHEN.into(),
            },
        )?;
        Ok(())
    })
    .expect("seed");
    Core::new(Arc::new(db)).expect("core")
}

fn runtime() -> tokio::runtime::Runtime {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .expect("runtime")
}

#[test]
fn a_stored_body_is_not_pending() {
    let core = seed(Some("https://example.com/post"));
    core.db()
        .with_conn(|conn| repo::articles::save_content(conn, "a1", "<p>Body</p>", "feed", 2, WHEN))
        .expect("store body");

    let detail = core.get_article("a1", false).expect("detail");
    assert_eq!(detail.content_html.as_deref(), Some("<p>Body</p>"));
    assert!(!detail.body_pending);
    assert!(!detail.excerpt_only, "a stored body is not an excerpt");
    assert_eq!(
        runtime()
            .block_on(core.ensure_body("a1"))
            .expect("ensure body"),
        BodyFetched::AlreadyStored,
        "a prefetch must not refetch a stored body"
    );
}

#[test]
fn a_missing_body_is_pending() {
    let core = seed(Some("https://example.com/post"));

    let detail = core.get_article("a1", false).expect("detail");
    assert!(detail.content_html.is_none());
    assert!(detail.body_pending, "the reader should expect the text");

    // The excerpt is already there: the window paints it while Rust fetches.
    assert_eq!(
        detail.article.summary.as_deref(),
        Some("The feed's own excerpt")
    );
}

#[test]
fn an_article_without_a_url_can_never_be_fetched() {
    let core = seed(None);

    let detail = core.get_article("a1", false).expect("detail");
    assert!(!detail.body_pending);
    assert!(
        detail.excerpt_only,
        "no link means the excerpt is the whole article"
    );
    assert_eq!(
        runtime()
            .block_on(core.ensure_body("a1"))
            .expect("ensure body"),
        BodyFetched::Unavailable
    );
}

#[test]
fn a_login_wall_is_not_worth_a_request() {
    let core = seed(Some("https://x.com/AnthropicAI/status/1"));

    let detail = core.get_article("a1", false).expect("detail");
    assert!(
        !detail.body_pending,
        "x.com serves a login wall, not the post text"
    );
    assert!(
        detail.excerpt_only,
        "the post's own words in the feed are all there is"
    );
    assert_eq!(
        runtime()
            .block_on(core.ensure_body("a1"))
            .expect("ensure body"),
        BodyFetched::Unavailable
    );
}

#[test]
fn a_failed_attempt_holds_the_next_fetch_back() {
    let core = seed(Some("https://example.com/post"));
    core.db()
        .with_conn(|conn| {
            repo::body_attempts::record_failure(
                conn,
                "a1",
                WHEN,
                "2999-01-01T00:00:00.000Z",
                Some("timed out"),
            )?;
            Ok(())
        })
        .expect("record failure");

    let detail = core.get_article("a1", false).expect("detail");
    assert!(!detail.body_pending, "the backoff is still running");
    assert_eq!(
        runtime()
            .block_on(core.ensure_body("a1"))
            .expect("ensure body"),
        BodyFetched::Deferred,
        "a prefetch must respect the backoff too"
    );
}

#[test]
fn a_due_attempt_is_worth_retrying() {
    let core = seed(Some("https://example.com/post"));
    core.db()
        .with_conn(|conn| {
            repo::body_attempts::record_failure(
                conn,
                "a1",
                WHEN,
                "2000-01-01T00:00:00.000Z",
                Some("timed out"),
            )?;
            Ok(())
        })
        .expect("record failure");

    assert!(core.get_article("a1", false).expect("detail").body_pending);
}

#[test]
fn a_missing_article_is_reported_not_pending() {
    let core = seed(Some("https://example.com/post"));
    let error = core.get_article("nope", false).expect_err("not found");
    assert_eq!(error.code, AppErrorCode::NotFound);
}
