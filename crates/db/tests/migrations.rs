#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use feedora_db::{Database, LATEST_VERSION, migrate_conn};
use feedora_shared::{AppError, AppErrorCode};

const BUSINESS_TABLES: [&str; 10] = [
    "categories",
    "feeds",
    "articles",
    "feed_entries",
    "reading_states",
    "article_contents",
    "feed_fetch_logs",
    "app_settings",
    "article_summaries",
    "article_body_attempts",
];

fn db_error(source: rusqlite::Error) -> AppError {
    AppError::database("database operation failed in test").with_source(source)
}

fn table_names(db: &Database) -> Vec<String> {
    db.with_conn(|conn| {
        let mut stmt = conn
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
            .map_err(db_error)?;
        let names = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(db_error)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(db_error)?;
        Ok(names)
    })
    .expect("read sqlite_master")
}

fn scalar_i64(db: &Database, sql: &'static str) -> i64 {
    db.with_conn(|conn| {
        conn.query_row(sql, [], |row| row.get::<_, i64>(0))
            .map_err(db_error)
    })
    .expect("scalar query")
}

fn migrated_db() -> Database {
    let db = Database::open_in_memory().expect("open in-memory db");
    db.migrate().expect("migrate");
    db
}

#[test]
fn empty_database_migrates_to_latest() {
    let db = Database::open_in_memory().expect("open in-memory db");

    assert_eq!(
        db.migrate().expect("migrate empty db"),
        LATEST_VERSION,
        "migrate must return LATEST_VERSION"
    );
    assert_eq!(LATEST_VERSION, 2, "bumped by 002_compress_bodies.sql");

    let tables = table_names(&db);
    for expected in BUSINESS_TABLES {
        assert!(
            tables.iter().any(|name| name == expected),
            "missing table {expected}; found {tables:?}"
        );
    }

    let stats = db.stats().expect("read stats");
    assert_eq!(stats.schema_version, LATEST_VERSION);
    assert_eq!(stats.feed_count, 0);
    assert_eq!(stats.article_count, 0);
    assert!(stats.page_size > 0, "page_size should come from PRAGMA");
    assert!(stats.page_count > 0, "page_count should come from PRAGMA");

    let json = serde_json::to_value(&stats).expect("serialize DbStats");
    for key in [
        "schemaVersion",
        "feedCount",
        "articleCount",
        "pageCount",
        "pageSize",
    ] {
        assert!(json.get(key).is_some(), "missing key {key}: {json}");
    }
}

#[test]
fn open_creates_parent_directory() {
    let root = std::env::temp_dir().join(format!(
        "feedora-db-test-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("system time before UNIX epoch")
            .as_nanos()
    ));
    let path = root.join("nested").join("feedora.db");

    let db = Database::open(&path).expect("open on-disk db");
    db.migrate().expect("migrate");
    assert!(path.exists(), "database file should be created: {path:?}");
    assert_eq!(
        db.schema_version().expect("read schema version"),
        LATEST_VERSION
    );

    drop(db);
    std::fs::remove_dir_all(&root).expect("remove temp dir");
}

#[test]
fn second_migrate_is_noop() {
    let db = migrated_db();

    assert_eq!(db.migrate().expect("repeated migrate"), LATEST_VERSION);
    assert_eq!(
        db.schema_version().expect("read schema version"),
        LATEST_VERSION
    );
    assert_eq!(
        scalar_i64(&db, "SELECT count(*) FROM schema_migrations"),
        i64::from(LATEST_VERSION),
        "repeated migrate must not duplicate version rows"
    );
}

#[test]
fn a_version_one_body_is_compressed_on_upgrade() {
    let conn = rusqlite::Connection::open_in_memory().expect("open in-memory db");
    let baseline = include_str!("../migrations/001_init.sql");
    conn.execute_batch(baseline).expect("apply the baseline");
    conn.execute_batch(
        "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL,
           checksum TEXT NOT NULL, applied_at TEXT NOT NULL);",
    )
    .expect("create the bookkeeping table");
    conn.execute(
        "INSERT INTO schema_migrations VALUES (1, 'init', ?1, '2026-12-01T00:00:00.000Z')",
        [feedora_shared::sha256_hex(baseline)],
    )
    .expect("record the baseline as applied");
    conn.execute(
        "INSERT INTO articles (id, title, first_seen_at, updated_at)
         VALUES ('a1', 'Title', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')",
        [],
    )
    .expect("insert the article");
    let html = format!("<p>{}</p>", "正文 body text. ".repeat(50));
    conn.execute(
        "INSERT INTO article_contents (article_id, format, html, source, word_count, updated_at)
         VALUES ('a1', 'html', ?1, 'feed', 10, '2026-12-01T00:00:00.000Z')",
        [&html],
    )
    .expect("insert a body in the pre-compression shape");

    assert_eq!(feedora_db::migrate(&conn).expect("upgrade"), LATEST_VERSION);

    let (encoding, body): (String, Vec<u8>) = conn
        .query_row(
            "SELECT encoding, body FROM article_contents WHERE article_id = 'a1'",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .expect("read the converted row");
    assert_eq!(encoding, "gzip", "the backfill re-encodes every plain row");
    assert!(
        body.len() < html.len(),
        "expected compression: {} of {} bytes",
        body.len(),
        html.len()
    );

    let detail = feedora_db::repo::articles::get(&conn, "a1")
        .expect("read the article")
        .expect("the article exists");
    assert_eq!(
        detail.content_html.as_deref(),
        Some(html.as_str()),
        "the text must survive the upgrade byte for byte; the summary hash is computed on it"
    );
}

#[test]
fn tampered_checksum_is_rejected() {
    let db = migrated_db();

    db.with_conn(|conn| {
        conn.execute(
            "UPDATE schema_migrations SET checksum = 'tampered' WHERE version = 1",
            [],
        )
        .map_err(db_error)?;
        Ok(())
    })
    .expect("tamper checksum");

    let error = db
        .migrate()
        .expect_err("checksum mismatch must refuse to start");
    assert_eq!(error.code, AppErrorCode::Database);
    assert!(
        error.user_message.contains("A migration file changed"),
        "message should explain the reason; got: {}",
        error.user_message
    );
}

#[test]
fn schema_version_is_zero_before_migrate() {
    let db = Database::open_in_memory().expect("open in-memory db");
    assert_eq!(db.schema_version().expect("read schema version"), 0);

    db.migrate().expect("migrate");
    assert_eq!(
        db.schema_version().expect("read schema version"),
        LATEST_VERSION
    );
}

#[test]
fn free_migrate_function_matches_method() {
    let conn = rusqlite::Connection::open_in_memory().expect("open in-memory db");
    conn.execute_batch("PRAGMA foreign_keys = ON;")
        .expect("enable foreign keys");

    assert_eq!(
        feedora_db::migrate(&conn).expect("free migrate function"),
        LATEST_VERSION
    );
    assert_eq!(
        migrate_conn(&conn).expect("repeated free migrate function"),
        LATEST_VERSION
    );
}

#[test]
#[expect(
    clippy::too_many_lines,
    reason = "one fixture covers cascade and restrict rules end to end"
)]
fn foreign_keys_are_enforced() {
    let db = migrated_db();

    db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO categories (id, name, created_at, updated_at)
             VALUES ('c1', 'Tech', '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z')",
            [],
        )
        .map_err(db_error)?;
        conn.execute(
            "INSERT INTO feeds (id, url, url_normalized, title, category_id, created_at, updated_at)
             VALUES ('f1', 'https://example.com/rss', 'https://example.com/rss', 'Example feed', 'c1',
                     '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z')",
            [],
        )
        .map_err(db_error)?;
        conn.execute(
            "INSERT INTO articles (id, title, first_seen_at, updated_at)
             VALUES ('a1', 'An article', '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z')",
            [],
        )
        .map_err(db_error)?;
        conn.execute(
            "INSERT INTO feed_entries (id, feed_id, article_id, entry_key, fetched_at, created_at)
             VALUES ('e1', 'f1', 'a1', 'guid:1',
                     '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z')",
            [],
        )
        .map_err(db_error)?;
        Ok(())
    })
    .expect("prepare foreign-key fixture");

    db.with_conn(|conn| {
        conn.execute("DELETE FROM categories WHERE id = 'c1'", [])
            .map_err(db_error)?;
        Ok(())
    })
    .expect("delete category");

    let category_id = db
        .with_conn(|conn| {
            conn.query_row("SELECT category_id FROM feeds WHERE id = 'f1'", [], |row| {
                row.get::<_, Option<String>>(0)
            })
            .map_err(db_error)
        })
        .expect("read feed category");
    assert!(
        category_id.is_none(),
        "feeds.category_id should be NULL after deleting the category; got {category_id:?}"
    );
    assert_eq!(scalar_i64(&db, "SELECT count(*) FROM feeds"), 1);

    db.with_conn(|conn| {
        conn.execute("DELETE FROM feeds WHERE id = 'f1'", [])
            .map_err(db_error)?;
        Ok(())
    })
    .expect("delete feed");

    assert_eq!(
        scalar_i64(&db, "SELECT count(*) FROM feed_entries"),
        0,
        "deleting a feed should cascade to feed_entries"
    );
    assert_eq!(
        scalar_i64(&db, "SELECT count(*) FROM articles"),
        1,
        "deleting a feed should keep articles"
    );
}

#[test]
fn snapshot_writes_a_readable_copy() {
    let db = migrated_db();
    let target = std::env::temp_dir().join(format!(
        "feedora-snapshot-{}-{}.db",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("system time before UNIX epoch")
            .as_nanos()
    ));

    db.snapshot(&target).expect("write snapshot");

    let copy = Database::open(&target).expect("open the copy");
    assert_eq!(
        copy.schema_version().expect("read schema version"),
        LATEST_VERSION
    );

    drop(copy);
    std::fs::remove_file(&target).expect("remove snapshot");
}
