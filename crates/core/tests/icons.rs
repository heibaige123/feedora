#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use feedora_core::Core;
use feedora_db::Database;
use feedora_db::repo;
use feedora_shared::AppErrorCode;

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01";

fn temp_dir(name: &str) -> PathBuf {
    std::env::temp_dir().join(format!(
        "feedora-core-icons-{name}-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time before UNIX epoch")
            .as_nanos()
    ))
}

fn setup(dir: &PathBuf) -> Core {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    db.with_conn(|conn| {
        repo::feeds::insert(
            conn,
            &repo::NewFeed {
                id: "f1".to_string(),
                url: "https://f1.example.com/rss".to_string(),
                url_normalized: "https://f1.example.com/rss".to_string(),
                site_url: Some("https://f1.example.com".to_string()),
                title: "Source One".to_string(),
                description: None,
                icon_url: None,
                feed_type: "rss".to_string(),
                created_at: "2026-12-01T00:00:00.000Z".to_string(),
            },
        )
    })
    .expect("insert feed");
    Core::new(std::sync::Arc::new(db))
        .expect("Core")
        .with_icon_dir(dir)
}

fn runtime() -> tokio::runtime::Runtime {
    tokio::runtime::Runtime::new().expect("tokio runtime")
}

#[test]
fn serves_a_cached_icon_without_touching_the_network() {
    let dir = temp_dir("hit");
    std::fs::create_dir_all(&dir).expect("create cache dir");
    std::fs::write(dir.join("f1.img"), PNG).expect("write cached icon");

    let core = setup(&dir);
    let icon = runtime()
        .block_on(core.feed_icon("f1"))
        .expect("read icon")
        .expect("cache hit");

    assert!(icon.starts_with("data:image/png;base64,"), "{icon}");
    assert!(!icon.contains(char::is_whitespace), "{icon}");

    std::fs::remove_dir_all(&dir).expect("remove temp dir");
}

#[test]
fn removing_a_feed_also_drops_its_icon() {
    let dir = temp_dir("purge");
    std::fs::create_dir_all(&dir).expect("create cache dir");
    std::fs::write(dir.join("f1.img"), PNG).expect("write cached icon");

    let core = setup(&dir);
    core.remove_feed("f1").expect("remove feed");
    assert!(
        !dir.join("f1.img").exists(),
        "cached icon should disappear with the feed: {dir:?}"
    );

    std::fs::remove_dir_all(&dir).expect("remove temp dir");
}

#[test]
fn unknown_feed_is_not_found() {
    let dir = temp_dir("missing");
    let core = setup(&dir);
    let error = runtime()
        .block_on(core.feed_icon("nope"))
        .expect_err("unknown feed must fail");
    assert_eq!(error.code, AppErrorCode::NotFound);

    std::fs::remove_dir_all(&dir).ok();
}
