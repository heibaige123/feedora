#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::path::{Path, PathBuf};

use feedora_db::backup;
use feedora_db::{Database, LATEST_VERSION, repo};
use feedora_shared::AppErrorCode;
use rusqlite::Connection;

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("feedora-dbbackup-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("create temp dir");
    dir
}

fn seeded_db(dir: &Path) -> Database {
    let db = Database::open(&dir.join("live.db")).expect("open");
    db.migrate().expect("migrate");
    db.with_conn(|conn| {
        repo::feeds::insert(
            conn,
            &repo::NewFeed {
                id: "f1".to_string(),
                url: "https://f1.example.com/rss".to_string(),
                url_normalized: "https://f1.example.com/rss".to_string(),
                site_url: None,
                title: "f1".to_string(),
                description: None,
                icon_url: None,
                feed_type: "rss".to_string(),
                created_at: "2026-12-01T00:00:00.000Z".to_string(),
            },
        )
    })
    .expect("insert feed");
    db
}

#[test]
fn inspect_reads_a_real_snapshot() {
    let dir = temp_dir("inspect");
    let db = seeded_db(&dir);
    let snapshot = dir.join("snap.db");
    db.snapshot(&snapshot).expect("snapshot");

    let info = backup::inspect(&snapshot).expect("inspect");
    assert_eq!(info.schema_version, LATEST_VERSION);
    assert_eq!(info.feed_count, 1);
    assert_eq!(info.article_count, 0);
    backup::verify_integrity(&snapshot).expect("integrity");

    std::fs::remove_dir_all(&dir).expect("clean temp dir");
}

#[test]
fn a_foreign_database_is_not_a_backup() {
    let dir = temp_dir("foreign");
    let path = dir.join("notes.db");
    Connection::open(&path)
        .expect("open foreign db")
        .execute_batch(
            "CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT);
             INSERT INTO notes (body) VALUES ('not a library');",
        )
        .expect("seed foreign db");

    let error = backup::inspect(&path).expect_err("refuse a foreign db");
    assert_eq!(error.code, AppErrorCode::InvalidInput);

    std::fs::remove_dir_all(&dir).expect("clean temp dir");
}

#[test]
fn a_future_schema_keeps_its_version() {
    // The migrator records versions in `schema_migrations`, never in the file
    // header; a backup from a future build still has the table we read.
    let dir = temp_dir("future");
    let db = seeded_db(&dir);
    let path = dir.join("future.db");
    db.snapshot(&path).expect("snapshot");
    Connection::open(&path)
        .expect("open snapshot")
        .execute(
            "INSERT INTO schema_migrations (version, name, checksum, applied_at)
             VALUES (99, 'future', 'x', '2030-01-01T00:00:00.000Z')",
            [],
        )
        .expect("stamp future schema");

    let info = backup::inspect(&path).expect("inspect");
    assert_eq!(info.schema_version, 99);

    std::fs::remove_dir_all(&dir).expect("clean temp dir");
}

#[test]
fn a_truncated_snapshot_fails_the_integrity_check() {
    let dir = temp_dir("truncated");
    let db = seeded_db(&dir);
    let path = dir.join("truncated.db");
    db.snapshot(&path).expect("snapshot");

    let file = std::fs::OpenOptions::new()
        .write(true)
        .open(&path)
        .expect("open for truncation");
    let length = file.metadata().expect("metadata").len();
    file.set_len(length / 2).expect("truncate");
    drop(file);

    let error = backup::verify_integrity(&path).expect_err("refuse a truncated file");
    assert_eq!(error.code, AppErrorCode::InvalidInput);

    std::fs::remove_dir_all(&dir).expect("clean temp dir");
}
