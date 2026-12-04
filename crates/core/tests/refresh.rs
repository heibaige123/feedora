#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;

use feedora_core::{Core, RefreshStatus};
use feedora_db::{Database, repo};

// Loopback is rejected by the SSRF guard before a socket is opened, so this is a
// deterministic failure with no network in the test.
fn core_with_unreachable_feed() -> Core {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    db.with_conn(|conn| {
        repo::feeds::insert(
            conn,
            &repo::NewFeed {
                id: "f1".into(),
                url: "http://127.0.0.1:9/rss".into(),
                url_normalized: "http://127.0.0.1:9/rss".into(),
                site_url: None,
                title: "Blocked".into(),
                description: None,
                icon_url: None,
                feed_type: "rss".into(),
                created_at: "2026-12-01T00:00:00.000Z".into(),
            },
        )?;
        Ok(())
    })
    .expect("insert feed");
    Core::new(Arc::new(db)).expect("core")
}

#[test]
fn a_failed_fetch_marks_the_feed_and_backs_off() {
    let core = core_with_unreachable_feed();
    let runtime = tokio::runtime::Runtime::new().expect("runtime");

    let result = runtime
        .block_on(core.refresh("f1"))
        .expect("refresh result");
    assert_eq!(result.status, RefreshStatus::Error);
    assert!(result.error_message.is_some());

    let feed = core
        .db()
        .with_conn(|conn| repo::feeds::get(conn, "f1"))
        .expect("read feed")
        .expect("feed row");
    assert_eq!(feed.last_status.as_deref(), Some("error"));
    assert_eq!(feed.consecutive_failures, 1);
    assert!(
        feed.last_error_message.is_some(),
        "the failure must be recorded on the feed"
    );

    let next = feed.next_fetch_at.expect("backoff deadline");
    assert!(
        next.as_str() > "2026-12-01T00:00:00.000Z",
        "backoff: {next}"
    );

    let bulk = runtime.block_on(core.refresh_all()).expect("refresh all");
    assert!(
        bulk.is_empty(),
        "a feed inside its error backoff is skipped by a bulk refresh"
    );
}

#[test]
fn a_bulk_refresh_announces_every_feed_and_every_finish() {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    db.with_conn(|conn| {
        for index in 0..3 {
            let id = format!("f{index}");
            repo::feeds::insert(
                conn,
                &repo::NewFeed {
                    id: id.clone(),
                    url: format!("http://127.0.0.1:9/{index}.xml"),
                    url_normalized: format!("http://127.0.0.1:9/{index}.xml"),
                    site_url: None,
                    title: id,
                    description: None,
                    icon_url: None,
                    feed_type: "rss".into(),
                    created_at: "2026-12-01T00:00:00.000Z".into(),
                },
            )?;
        }
        Ok(())
    })
    .expect("insert feeds");

    let core = Core::new(Arc::new(db)).expect("core");
    let seen = Arc::new(std::sync::Mutex::new(Vec::new()));
    let sink = Arc::clone(&seen);
    core.observe_refresh_progress(Arc::new(move |step| {
        sink.lock().expect("progress lock").push(step);
    }));

    let runtime = tokio::runtime::Runtime::new().expect("runtime");
    let results = runtime.block_on(core.refresh_all()).expect("refresh all");
    assert_eq!(results.len(), 3, "every feed fails, none is skipped");

    let steps = seen.lock().expect("progress lock");
    assert_eq!(steps.len(), 6, "one start and one finish per feed");
    let starts: Vec<_> = steps.iter().filter(|step| step.running).collect();
    assert_eq!(starts.len(), 3);
    assert!(starts.iter().all(|step| step.total == 3 && step.done == 0));
    // The count is monotonic and reaches the total: three lanes finish out of order,
    // so `done` is the only thing the header can sort of trust.
    let mut finished: Vec<i32> = steps
        .iter()
        .filter(|step| !step.running)
        .map(|step| step.done)
        .collect();
    finished.sort_unstable();
    assert_eq!(finished, vec![1, 2, 3]);
    assert!(steps.iter().all(|step| step.total == 3));
}
