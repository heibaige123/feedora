#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;

use feedora_core::Core;
use feedora_db::Database;
use feedora_db::repo;

fn empty_core() -> Core {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    Core::new(Arc::new(db)).expect("Core")
}

fn core_with_feeds() -> Core {
    let core = empty_core();
    for (id, title) in [("f1", "Source One"), ("f2", "Source Two")] {
        core.db()
            .with_conn(|conn| {
                repo::feeds::insert(
                    conn,
                    &repo::NewFeed {
                        id: id.to_string(),
                        url: format!("https://{id}.example.com/rss"),
                        url_normalized: format!("https://{id}.example.com/rss"),
                        site_url: None,
                        title: title.to_string(),
                        description: None,
                        icon_url: None,
                        feed_type: "rss".to_string(),
                        created_at: "2026-12-01T00:00:00.000Z".to_string(),
                    },
                )
            })
            .expect("insert feed");
    }
    core
}

#[test]
fn export_then_import_round_trips_groups() {
    let source = core_with_feeds();
    let group = source.create_category("Tech").expect("create group");
    source
        .set_feed_category("f1", Some(&group.id))
        .expect("assign group");

    let xml = source.export_opml().expect("export");
    assert!(xml.contains("xmlUrl=\"https://f1.example.com/rss\""));
    assert!(xml.contains("text=\"Tech\""));

    let target = empty_core();
    let summary = target.import_opml(&xml).expect("import");
    assert_eq!(summary.imported, 2);
    assert_eq!(summary.groups_created, 1);

    let feeds = target.list_feeds().expect("list feeds");
    assert_eq!(feeds.len(), 2);
    let grouped = feeds
        .iter()
        .find(|feed| feed.feed.title == "Source One")
        .expect("Source One");
    assert_eq!(
        grouped.feed.category_id.as_deref(),
        Some(group_id_of(&target).as_str())
    );
}

fn group_id_of(core: &Core) -> String {
    core.list_categories().expect("list groups")[0].id.clone()
}

#[test]
fn export_then_import_round_trips_tags() {
    let source = core_with_feeds();
    source
        .set_feed_tags("f1", &["rust".to_string(), "reading".to_string()])
        .expect("tag the feed");

    let xml = source.export_opml().expect("export");
    // Tag order is the tag table's (name, NOCASE), not the order they were set in.
    assert!(xml.contains("feedora:tags=\"reading,rust\""), "{xml}");

    let target = empty_core();
    target.import_opml(&xml).expect("import");

    let feeds = target.list_feeds().expect("list feeds");
    let tagged = feeds
        .iter()
        .find(|feed| feed.feed.title == "Source One")
        .expect("Source One");
    let mut names: Vec<&str> = tagged.tags.iter().map(|tag| tag.name.as_str()).collect();
    names.sort_unstable();
    assert_eq!(
        names,
        vec!["reading", "rust"],
        "the export's tags must land"
    );

    let untagged = feeds
        .iter()
        .find(|feed| feed.feed.title == "Source Two")
        .expect("Source Two");
    assert!(untagged.tags.is_empty());
}

#[test]
fn import_skips_duplicates_and_invalid_urls() {
    let core = empty_core();
    let xml = r#"<opml version="2.0"><body>
        <outline type="rss" text="A" xmlUrl="https://a.example/rss"/>
        <outline type="rss" text="A duplicate" xmlUrl="https://a.example/rss"/>
        <outline type="rss" text="bad url" xmlUrl="ftp://b.example/rss"/>
    </body></opml>"#;

    let summary = core.import_opml(xml).expect("import");
    assert_eq!(summary.imported, 1);
    assert_eq!(summary.skipped, 2);

    let again = core.import_opml(xml).expect("import again");
    assert_eq!(again.imported, 0);
    assert_eq!(again.skipped, 3);
}

#[test]
fn empty_opml_is_rejected() {
    let core = empty_core();
    let error = core
        .import_opml("<opml><body></body></opml>")
        .expect_err("empty list should fail");
    assert_eq!(error.code, feedora_shared::AppErrorCode::InvalidInput);
}

#[test]
fn imported_feeds_have_no_fetch_metadata_so_they_refresh_immediately() {
    let core = empty_core();
    core.import_opml(r#"<opml><body><outline xmlUrl="https://a.example/rss"/></body></opml>"#)
        .expect("import");
    let feed = &core.list_feeds().expect("list feeds")[0].feed;
    assert_eq!(feed.title, "https://a.example/rss");
    assert!(feed.last_fetched_at.is_none());
    assert_eq!(feed.feed_type, "unknown");
}

#[test]
fn export_writes_the_file_the_reader_chose() {
    let core = core_with_feeds();
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("my-subscriptions.opml");

    core.export_opml_to(&path.to_string_lossy())
        .expect("export to the chosen path");

    let written = std::fs::read_to_string(&path).expect("read the export");
    assert!(written.contains(r#"xmlUrl="https://f1.example.com/rss""#));
    assert!(written.contains("Source Two"));
}

#[test]
fn export_refuses_a_relative_path() {
    let core = core_with_feeds();
    let error = core
        .export_opml_to("subscriptions.opml")
        .expect_err("the save dialog always returns an absolute path");
    assert_eq!(error.code, feedora_shared::AppErrorCode::InvalidInput);
}
