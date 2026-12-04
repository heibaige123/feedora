#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

//! Bodies are the one part of the schema whose storage format is code, not SQL: the
//! rows live gzipped (`crates/db/src/content.rs`) and `002` converts a database from
//! the plain-text shape. These tests cover the two halves that a unit test cannot:
//! the upgrade path over a database that was really written by `001`, and the page
//! accounting afterwards.

use feedora_db::{Database, LATEST_VERSION};

fn migrated_db() -> Database {
    let db = Database::open_in_memory().expect("open in-memory db");
    db.migrate().expect("migrate");
    db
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

/// Bodies are stored gzipped, so a fixture of one repeated character would shrink to
/// nothing and free no page. One long hex buffer is sliced per row instead: hex
/// carries four bits per character and every row is a different window.
fn filler() -> String {
    let mut out = String::with_capacity((1 << 20) + 64);
    let mut counter = 0;
    while out.len() < (1 << 20) {
        out.push_str(&feedora_shared::sha256_hex(&format!("seed-{counter}")));
        counter += 1;
    }
    out
}

fn body(filler: &str, index: usize, bytes: usize) -> String {
    let span = filler.len() - bytes;
    let start = (index * 7919) % span;
    filler[start..start + bytes].to_string()
}

#[test]
fn pages_a_migration_frees_are_handed_back() {
    const NOW: &str = "2026-12-04T00:00:00.000Z";
    const CUTOFF: &str = "2026-11-04T00:00:00.000Z";
    let db = migrated_db();
    let filler = filler();
    db.with_conn(|conn| {
        for index in 0..60usize {
            let id = format!("a{index:02}");
            let seen = "2026-12-01T00:00:00.000Z";
            feedora_db::repo::articles::insert_or_get(
                conn,
                &feedora_db::repo::NewArticle {
                    id: id.clone(),
                    url: Some(format!("https://example.com/{id}")),
                    canonical_url_hash: Some(id.clone()),
                    title: id.clone(),
                    author: None,
                    summary: None,
                    image_url: None,
                    site_name: None,
                    published_at: Some(seen.to_string()),
                    first_seen_at: seen.to_string(),
                },
            )?;
            feedora_db::repo::articles::save_content(
                conn,
                &id,
                &body(&filler, index, 300_000),
                "feed",
                10,
                seen,
            )?;
        }
        Ok(())
    })
    .expect("seed articles");

    let ids: Vec<String> = db
        .with_conn(|conn| feedora_db::repo::storage::oldest_unstarred(conn, 1_000))
        .expect("collect ids");
    assert_eq!(ids.len(), 60);
    db.with_conn(|conn| feedora_db::repo::storage::delete_articles(conn, &ids, NOW, CUTOFF))
        .expect("delete the articles");

    let freed = db
        .with_conn(feedora_db::repo::storage::usage)
        .expect("usage after deleting");
    assert!(
        freed.free_bytes >= 8 * 1024 * 1024,
        "fixture should free enough to be worth a vacuum: {freed:?}"
    );

    db.migrate().expect("migrate reclaims freed pages");

    let after = db
        .with_conn(feedora_db::repo::storage::usage)
        .expect("usage after reclaiming");
    assert_eq!(
        after.free_bytes, 0,
        "vacuum should leave nothing on the freelist"
    );
}
