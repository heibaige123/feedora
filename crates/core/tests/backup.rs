#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::path::{Path, PathBuf};
use std::sync::Arc;

use feedora_core::Core;
use feedora_db::{Database, LATEST_VERSION, repo};
use feedora_shared::AppErrorCode;

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("feedora-backup-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("create temp dir");
    dir
}

fn core_in(dir: &Path) -> Core {
    let db = Database::open(&dir.join("live.db")).expect("open");
    db.migrate().expect("migrate");
    Core::new(Arc::new(db))
        .expect("core")
        .with_backup_dir(dir.join("backups"))
}

fn insert_feed(core: &Core, id: &str) {
    core.db()
        .with_conn(|conn| {
            repo::feeds::insert(
                conn,
                &repo::NewFeed {
                    id: id.to_string(),
                    url: format!("https://{id}.example.com/rss"),
                    url_normalized: format!("https://{id}.example.com/rss"),
                    site_url: None,
                    title: id.to_string(),
                    description: None,
                    icon_url: None,
                    feed_type: "rss".to_string(),
                    created_at: "2026-12-01T00:00:00.000Z".to_string(),
                },
            )
        })
        .expect("insert feed");
}

fn insert_article(core: &Core, id: &str) {
    core.db()
        .with_conn(|conn| {
            repo::articles::insert_or_get(
                conn,
                &repo::NewArticle {
                    id: id.to_string(),
                    url: Some(format!("https://example.com/{id}")),
                    canonical_url_hash: Some(id.to_string()),
                    title: id.to_string(),
                    author: None,
                    summary: None,
                    image_url: None,
                    site_name: None,
                    published_at: Some("2026-12-01T00:00:00.000Z".to_string()),
                    first_seen_at: "2026-12-01T00:00:00.000Z".to_string(),
                },
            )
        })
        .expect("insert article");
}

fn feed_ids(core: &Core) -> Vec<String> {
    core.list_feeds()
        .expect("list feeds")
        .into_iter()
        .map(|summary| summary.feed.id)
        .collect()
}

#[test]
fn a_created_backup_is_listed_with_its_contents() {
    let dir = temp_dir("list");
    let core = core_in(&dir);
    insert_feed(&core, "f1");
    insert_article(&core, "a1");

    let backup = core.create_backup().expect("create backup");
    assert!(Path::new(&backup).is_file());

    let entries = core.list_backups().expect("list");
    assert_eq!(entries.len(), 1);
    assert_eq!(
        entries[0].name,
        Path::new(&backup).file_name().unwrap().to_str().unwrap()
    );
    assert_eq!(entries[0].feeds, 1);
    assert_eq!(entries[0].articles, 1);
    assert!(entries[0].problem.is_none(), "{:?}", entries[0].problem);
    assert!(entries[0].bytes > 0.0);

    std::fs::remove_dir_all(&dir).expect("clean temp dir");
}

#[test]
fn restore_swaps_the_library_and_keeps_a_safety_copy() {
    let dir = temp_dir("roundtrip");
    let core = core_in(&dir);
    insert_feed(&core, "f1");
    insert_article(&core, "a1");
    let backup = core.create_backup().expect("create backup");
    insert_feed(&core, "f2");
    insert_article(&core, "a2");

    let outcome = core.restore_backup(&backup).expect("restore the backup");
    assert_eq!(outcome.feeds, 1);
    assert_eq!(outcome.articles, 1);
    assert_eq!(outcome.schema_version, LATEST_VERSION);
    assert_eq!(feed_ids(&core), ["f1"]);
    assert!(Path::new(&outcome.safety_copy).is_file());

    // The safety copy is a normal row, newest first, and restoring it undoes the
    // restore — that is the whole point of writing it.
    let after = core.list_backups().expect("list after restore");
    assert_eq!(after.len(), 2);
    assert!(after[0].name.starts_with("feedora-pre-restore"));
    let undone = core.restore_backup(&after[0].path).expect("undo");
    assert_eq!(undone.feeds, 2);
    assert_eq!(feed_ids(&core), ["f1", "f2"]);

    std::fs::remove_dir_all(&dir).expect("clean temp dir");
}

#[test]
fn a_file_that_is_not_a_library_is_refused() {
    let dir = temp_dir("foreign");
    let core = core_in(&dir);
    insert_feed(&core, "f1");
    let backups = dir.join("backups");
    std::fs::create_dir_all(&backups).expect("backup dir");
    let junk = backups.join("notes.db");
    std::fs::write(&junk, b"this is not SQLite, whatever the extension says").expect("write");

    let entries = core.list_backups().expect("list");
    assert_eq!(entries.len(), 1);
    assert_eq!(
        entries[0].problem.as_deref(),
        Some("That file is not a Feedora backup")
    );

    let error = core
        .restore_backup(&junk.to_string_lossy())
        .expect_err("refuse a foreign file");
    assert_eq!(error.code, AppErrorCode::InvalidInput);
    assert_eq!(feed_ids(&core), ["f1"]);

    std::fs::remove_dir_all(&dir).expect("clean temp dir");
}

#[test]
fn a_truncated_backup_is_refused() {
    let dir = temp_dir("truncated");
    let core = core_in(&dir);
    insert_feed(&core, "f1");
    let backup = core.create_backup().expect("create backup");

    // Half a file keeps page 1 (and its page count) but loses the pages it
    // promises — the shape of a copy that ran out of disk.
    let file = std::fs::OpenOptions::new()
        .write(true)
        .open(&backup)
        .expect("open backup for truncation");
    let length = file.metadata().expect("metadata").len();
    file.set_len(length / 2).expect("truncate");
    drop(file);
    insert_feed(&core, "f2");

    let error = core
        .restore_backup(&backup)
        .expect_err("refuse a truncated file");
    assert_eq!(error.code, AppErrorCode::InvalidInput);
    assert_eq!(feed_ids(&core), ["f1", "f2"]);

    std::fs::remove_dir_all(&dir).expect("clean temp dir");
}

#[test]
fn only_files_in_the_backup_folder_can_be_restored() {
    let dir = temp_dir("outside");
    let core = core_in(&dir);
    insert_feed(&core, "f1");
    let backup = core.create_backup().expect("create backup");
    let outside = dir.join("somewhere-else.db");
    std::fs::copy(&backup, &outside).expect("copy out of the folder");

    let error = core
        .restore_backup(&outside.to_string_lossy())
        .expect_err("refuse a file outside the folder");
    assert_eq!(error.code, AppErrorCode::InvalidInput);

    let missing = dir.join("backups").join("never-written.db");
    let error = core
        .restore_backup(&missing.to_string_lossy())
        .expect_err("refuse a file that is not there");
    assert_eq!(error.code, AppErrorCode::NotFound);

    std::fs::remove_dir_all(&dir).expect("clean temp dir");
}
