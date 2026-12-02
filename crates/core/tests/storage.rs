#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;

use feedora_core::{Core, DEFAULT_STORAGE_LIMIT_BYTES};
use feedora_db::{Database, repo};

fn core() -> Core {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    Core::new(Arc::new(db)).expect("core")
}

fn seed(core: &Core, count: i32, body_bytes: usize) {
    let body = format!("<p>{}</p>", "x".repeat(body_bytes));
    core.db()
        .with_conn(|conn| {
            for index in 0..count {
                let id = format!("a{index:03}");
                // Oldest first: the index doubles as the publication date order.
                let seen = format!("2026-01-01T00:{:02}:{:02}.000Z", index / 60, index % 60);
                repo::articles::insert_or_get(
                    conn,
                    &repo::NewArticle {
                        id: id.clone(),
                        url: Some(format!("https://example.com/{id}")),
                        canonical_url_hash: Some(id.clone()),
                        title: id.clone(),
                        author: None,
                        summary: None,
                        image_url: None,
                        site_name: None,
                        published_at: Some(seen.clone()),
                        first_seen_at: seen,
                    },
                )?;
                repo::articles::save_content(
                    conn,
                    &id,
                    &body,
                    "feed",
                    10,
                    "2026-01-01T00:00:00.000Z",
                )?;
            }
            Ok(())
        })
        .expect("seed articles");
}

fn exists(core: &Core, id: &str) -> bool {
    core.db()
        .with_conn(|conn| repo::articles::exists(conn, id))
        .expect("read article")
}

#[test]
fn the_default_cap_is_200_megabytes() {
    let core = core();
    let usage = core.storage_usage().expect("usage");
    assert_eq!(usage.limit_bytes, Some(DEFAULT_STORAGE_LIMIT_BYTES as f64));
    assert_eq!(usage.article_count, 0);
}

#[test]
fn an_unlimited_cap_never_evicts() {
    let core = core();
    seed(&core, 30, 200_000);
    core.set_storage_limit(None).expect("unlimited");
    let usage = core.storage_usage().expect("usage");
    assert_eq!(usage.limit_bytes, None);
    assert_eq!(core.enforce_storage_limit().expect("enforce"), 0);
    assert_eq!(usage.article_count, 30);
}

#[test]
fn shrinking_the_cap_evicts_the_oldest_and_keeps_starred() {
    let core = core();
    seed(&core, 60, 200_000);
    core.db()
        .with_conn(|conn| {
            repo::reading::set_starred(conn, "a000", true, "2026-01-01T00:00:00.000Z")
        })
        .expect("star the oldest");

    let before = core.storage_usage().expect("usage");
    let usage = core.set_storage_limit(Some(10 * 1024 * 1024)).expect("cap");
    assert!(usage.used_bytes <= 10.0 * 1024.0 * 1024.0, "{usage:?}");
    assert!(usage.article_count < before.article_count, "{usage:?}");
    assert!(exists(&core, "a000"), "starred article must survive");
    assert!(!exists(&core, "a001"), "the next oldest must be gone");
}

#[test]
fn a_starred_only_library_stays_above_the_cap() {
    let core = core();
    seed(&core, 60, 200_000);
    core.db()
        .with_conn(|conn| {
            for index in 0..60 {
                repo::reading::set_starred(
                    conn,
                    &format!("a{index:03}"),
                    true,
                    "2026-01-01T00:00:00.000Z",
                )?;
            }
            Ok(())
        })
        .expect("star everything");

    assert_eq!(core.enforce_storage_limit().expect("enforce"), 0);
    assert_eq!(core.storage_usage().expect("usage").article_count, 60);
}

#[test]
fn a_cap_outside_the_supported_range_is_rejected() {
    let core = core();
    let error = core
        .set_storage_limit(Some(1024))
        .expect_err("1 KB is not a usable cap");
    assert_eq!(error.code, feedora_shared::AppErrorCode::InvalidInput);
}

#[test]
fn a_purge_empties_everything_but_the_stars() {
    let core = core();
    seed(&core, 30, 100_000);
    core.db()
        .with_conn(|conn| {
            repo::reading::set_starred(conn, "a003", true, "2026-01-01T00:00:00.000Z")
        })
        .expect("star one article");

    let outcome = core.purge_unstarred_articles().expect("purge");
    assert_eq!(outcome.removed, 29);
    assert_eq!(outcome.usage.article_count, 1);
    assert!(exists(&core, "a003"), "the starred article must survive");
    assert!(!exists(&core, "a000"));
    assert!(
        outcome.usage.used_bytes < 1.0 * 1024.0 * 1024.0,
        "{outcome:?}"
    );
}
