#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};

use feedora_core::Core;
use feedora_db::Database;
use feedora_db::repo;

const WHEN: &str = "2026-12-02T00:00:00.000Z";

fn seed(db: &Database) {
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
                url: Some("https://example.com/1".into()),
                canonical_url_hash: Some("hash-1".into()),
                title: "Post".into(),
                author: None,
                summary: None,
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
}

fn watching_core() -> (Core, Arc<AtomicUsize>) {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    seed(&db);
    let core = Core::new(Arc::new(db)).expect("core");
    let hits = Arc::new(AtomicUsize::new(0));
    let counter = Arc::clone(&hits);
    core.observe_changes(Arc::new(move || {
        counter.fetch_add(1, Ordering::SeqCst);
    }));
    (core, hits)
}

#[test]
fn a_read_flip_notifies_the_listener() {
    let (core, hits) = watching_core();
    core.set_read("a1", true).expect("mark read");
    assert_eq!(hits.load(Ordering::SeqCst), 1);
}

#[test]
fn a_mark_all_with_nothing_to_mark_does_not_notify() {
    let (core, hits) = watching_core();
    core.set_read("a1", true).expect("mark read");
    core.mark_all_read(None, None, &[]).expect("mark all");
    assert_eq!(hits.load(Ordering::SeqCst), 1);
}

#[test]
fn deleting_a_feed_with_its_articles_notifies_again() {
    let (core, hits) = watching_core();
    core.set_read("a1", true).expect("mark read");
    core.remove_feed("f1").expect("remove");
    assert_eq!(hits.load(Ordering::SeqCst), 2);
    assert_eq!(core.counts().expect("counts").unread, 0);
}

#[test]
fn a_core_without_a_listener_stays_quiet() {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    seed(&db);
    let core = Core::new(Arc::new(db)).expect("core");
    core.set_read("a1", true).expect("mark read");
}
