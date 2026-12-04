#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;

use feedora_core::{Core, DEFAULT_STORAGE_LIMIT_BYTES};
use feedora_db::{Database, repo};

fn core() -> Core {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    Core::new(Arc::new(db)).expect("core")
}

/// Bodies are stored gzipped, so a fixture of one repeated character would shrink to
/// almost nothing and never reach the cap. One long hex buffer is sliced per row
/// instead: hex carries four bits per character and every row is a different window,
/// so a body keeps roughly its own size while the fixture still builds in
/// milliseconds.
fn filler() -> String {
    let mut out = String::with_capacity((1 << 20) + 64);
    let mut counter = 0;
    while out.len() < (1 << 20) {
        out.push_str(&feedora_shared::sha256_hex(&format!("seed-{counter}")));
        counter += 1;
    }
    out
}

fn body(filler: &str, index: i32, bytes: usize) -> String {
    let span = filler.len() - bytes;
    let start = (usize::try_from(index).unwrap_or(0) * 7919) % span;
    filler[start..start + bytes].to_string()
}

fn seed(core: &Core, count: i32, body_bytes: usize) {
    let filler = filler();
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
                    &body(&filler, index, body_bytes),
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
    // 60 x 400 KB of hex is ~24 MB before compression and ~14 MB after it, so the
    // library starts above the 10 MB floor a cap is allowed to have.
    seed(&core, 60, 400_000);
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
    seed(&core, 60, 400_000);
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

fn scratch_dir(name: &str) -> std::path::PathBuf {
    std::env::temp_dir().join(format!(
        "feedora-core-storage-{name}-{}",
        std::process::id()
    ))
}

#[test]
fn the_cap_counts_the_icon_cache_and_reports_the_backups() {
    let dir = scratch_dir("usage");
    let icons = dir.join("icons");
    let backups = dir.join("backups");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&icons).expect("icons dir");
    std::fs::create_dir_all(&backups).expect("backups dir");
    // 3 MB of "icons" and a 5 MB snapshot: the panel has to see both, while only the
    // icons push the cap.
    std::fs::write(icons.join("f1.img"), vec![1u8; 3 * 1024 * 1024]).expect("icon file");
    std::fs::write(backups.join("feedora-1.db"), vec![2u8; 5 * 1024 * 1024])
        .expect("snapshot file");
    std::fs::write(backups.join("feedora.opml"), b"<opml/>").expect("opml file");

    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    let core = Core::new(Arc::new(db))
        .expect("core")
        .with_icon_dir(&icons)
        .with_backup_dir(&backups);

    let usage = core.storage_usage().expect("usage");
    assert_eq!(usage.icons_bytes, 3.0 * 1024.0 * 1024.0);
    assert_eq!(
        usage.used_bytes,
        usage.library_bytes + usage.icons_bytes,
        "the cap governs pages and icons together"
    );
    assert_eq!(usage.backups_bytes, 5.0 * 1024.0 * 1024.0 + 7.0);
    assert_eq!(usage.backup_count, 1, "the OPML export is not a snapshot");

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn the_cap_counts_the_icon_cache() {
    let dir = scratch_dir("cap");
    let icons = dir.join("icons");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&icons).expect("icons dir");
    // 9.5 MB of icons inside the smallest cap a reader may set (10 MB): with the
    // article pages on top of it the cap is over, and a cap that only counted pages
    // would evict nothing here. The icons must still fit once every page is gone.
    std::fs::write(icons.join("f1.img"), vec![1u8; 9_500_000]).expect("icon file");

    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    let core = Core::new(Arc::new(db)).expect("core").with_icon_dir(&icons);
    seed(&core, 5, 400_000);

    let before = core.storage_usage().expect("usage");
    assert_eq!(before.article_count, 5);
    let after = core.set_storage_limit(Some(10 * 1024 * 1024)).expect("cap");
    assert_eq!(after.article_count, 0, "the icons left no room: {after:?}");
    assert!(after.used_bytes <= 10.0 * 1024.0 * 1024.0, "{after:?}");
    let _ = std::fs::remove_dir_all(&dir);
}
