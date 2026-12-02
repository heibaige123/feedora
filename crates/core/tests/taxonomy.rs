#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use feedora_core::{ArticleQuery, ArticleView, Core};
use feedora_db::Database;
use feedora_db::repo;
use feedora_shared::AppErrorCode;

fn setup() -> Core {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    for (id, title) in [
        ("f1", "Source One"),
        ("f2", "Source Two"),
        ("f3", "Source Three"),
    ] {
        db.with_conn(|conn| {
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
    Core::new(std::sync::Arc::new(db)).expect("Core")
}

fn feed_ids(core: &Core) -> Vec<String> {
    core.list_feeds()
        .expect("list feeds")
        .into_iter()
        .map(|summary| summary.feed.id)
        .collect()
}

#[test]
fn group_lifecycle_and_duplicate_names() {
    let core = setup();
    let group = core.create_category("Tech").expect("create group");
    assert_eq!(core.list_categories().expect("list groups").len(), 1);

    let error = core
        .create_category("  Tech ")
        .expect_err("duplicate name should fail");
    assert_eq!(error.code, AppErrorCode::InvalidInput);

    core.rename_category(&group.id, "Engineering")
        .expect("rename");
    assert_eq!(
        core.list_categories().expect("list groups")[0].name,
        "Engineering".to_string()
    );
}

#[test]
fn assigning_group_moves_unread_and_delete_keeps_feed() {
    let core = setup();
    let group = core.create_category("Tech").expect("create group");
    core.set_feed_category("f1", Some(&group.id))
        .expect("assign group");

    let summary = core.list_categories().expect("list groups");
    assert_eq!(summary[0].feed_count, 1);

    core.delete_category(&group.id).expect("delete group");
    assert_eq!(feed_ids(&core).len(), 3);
    let feeds = core.list_feeds().expect("list feeds");
    assert!(feeds.iter().all(|feed| feed.feed.category_id.is_none()));
}

#[test]
fn feed_tags_are_created_on_demand_and_pruned() {
    let core = setup();
    let tags = core
        .set_feed_tags("f1", &["Rust".into(), "Web".into()])
        .expect("tag feed");
    assert_eq!(tags.len(), 2);
    assert_eq!(core.list_tags().expect("list tags").len(), 2);

    core.set_feed_tags("f1", &["rust".into()])
        .expect("update tags");
    assert_eq!(core.list_feeds().expect("list feeds")[0].tags.len(), 1);
    assert_eq!(
        core.list_tags().expect("list tags").len(),
        1,
        "orphan tags should be pruned"
    );

    let tag_id = core.list_tags().expect("list tags")[0].id.clone();
    core.rename_tag(&tag_id, "Rustacean").expect("rename tag");
    assert_eq!(
        core.list_tags().expect("list tags")[0].name,
        "Rustacean".to_string()
    );
}

#[test]
fn removing_a_feed_prunes_its_orphan_tags() {
    let core = setup();
    core.set_feed_tags("f1", &["Rust".into()])
        .expect("tag feed");
    assert_eq!(core.list_tags().expect("list tags").len(), 1);

    core.remove_feed("f1").expect("remove feed");

    assert!(
        core.list_tags().expect("list tags").is_empty(),
        "tags used only by this feed should disappear with it"
    );
}

#[test]
fn reorder_rejects_stale_list_and_writes_order() {
    let core = setup();
    let all = feed_ids(&core);

    let error = core
        .reorder_feeds(&all[..2])
        .expect_err("stale list should fail");
    assert_eq!(error.code, AppErrorCode::InvalidInput);

    let mut reversed = all;
    reversed.reverse();
    core.reorder_feeds(&reversed).expect("reorder");
    assert_eq!(feed_ids(&core), reversed);
}

#[test]
fn reorder_groups_follows_given_order() {
    let core = setup();
    let first = core.create_category("One").expect("create group");
    let second = core.create_category("Two").expect("create group");
    core.reorder_categories(&[second.id, first.id])
        .expect("reorder");

    let names: Vec<String> = core
        .list_categories()
        .expect("list groups")
        .into_iter()
        .map(|group| group.name)
        .collect();
    assert_eq!(names, vec!["Two".to_string(), "One".to_string()]);
}

fn parsed(titles: &[&str]) -> feedora_feed::ParsedFeed {
    feedora_feed::ParsedFeed {
        title: "Source".into(),
        site_url: None,
        description: None,
        icon_url: None,
        kind: feedora_feed::FeedKind::Rss,
        entries: titles
            .iter()
            .map(|title| feedora_feed::ParsedEntry {
                entry_key: format!("g:{title}"),
                guid: Some(title.to_string()),
                url: Some(format!("https://e.com/{title}")),
                title: title.to_string(),
                summary: None,
                author: None,
                published_at: Some("2026-12-01T00:00:00.000Z".into()),
                content_html: None,
                image_url: None,
            })
            .collect(),
    }
}

fn query(category_id: Option<String>, tag_ids: Vec<String>) -> ArticleQuery {
    ArticleQuery {
        view: ArticleView::All,
        feed_id: None,
        category_id,
        tag_ids,
        ungrouped: false,
        limit: None,
        offset: None,
    }
}

#[test]
fn filtering_by_category_or_tag_only_returns_matching_feeds() {
    let core = setup();
    core.ingest("f1", &parsed(&["One"])).expect("ingest f1");
    core.ingest("f2", &parsed(&["Two"])).expect("ingest f2");

    let group = core.create_category("Tech").expect("create group");
    core.set_feed_category("f1", Some(&group.id))
        .expect("assign group");
    core.set_feed_tags("f1", &["Rust".into()])
        .expect("tag feed");
    let tag_id = core.list_tags().expect("list tags")[0].id.clone();

    let by_group = core
        .list_articles(&query(Some(group.id), Vec::new()))
        .expect("by group");
    assert_eq!(by_group.items.len(), 1);
    assert_eq!(by_group.items[0].title, "One");

    let by_tag = core
        .list_articles(&query(None, vec![tag_id]))
        .expect("by tag");
    assert_eq!(by_tag.items.len(), 1);
    assert_eq!(by_tag.items[0].title, "One");
}

#[test]
fn filtering_by_several_tags_returns_the_union() {
    let core = setup();
    core.ingest("f1", &parsed(&["One"])).expect("ingest f1");
    core.ingest("f2", &parsed(&["Two"])).expect("ingest f2");
    core.set_feed_tags("f1", &["Rust".into()]).expect("tag f1");
    core.set_feed_tags("f2", &["Web".into()]).expect("tag f2");

    let tags = core.list_tags().expect("list tags");
    let ids: Vec<String> = tags.iter().map(|tag| tag.id.clone()).collect();
    let union = core
        .list_articles(&query(None, ids.clone()))
        .expect("by tags");
    assert_eq!(union.items.len(), 2);

    let single = core
        .list_articles(&query(None, vec![ids[0].clone()]))
        .expect("by one tag");
    assert_eq!(single.items.len(), 1);
}

#[test]
fn ungrouped_filter_returns_only_feeds_without_a_category() {
    let core = setup();
    core.ingest("f1", &parsed(&["One"])).expect("ingest f1");
    core.ingest("f2", &parsed(&["Two"])).expect("ingest f2");
    let group = core.create_category("Tech").expect("create group");
    core.set_feed_category("f1", Some(&group.id))
        .expect("assign group");

    let ungrouped = core
        .list_articles(&ArticleQuery {
            ungrouped: true,
            ..query(None, Vec::new())
        })
        .expect("ungrouped");
    assert_eq!(ungrouped.items.len(), 1);
    assert_eq!(ungrouped.items[0].title, "Two");
}

#[test]
fn pagination_returns_disjoint_pages() {
    let core = setup();
    core.ingest("f1", &parsed(&["One", "Two", "Three"]))
        .expect("ingest");

    let first = core
        .list_articles(&ArticleQuery {
            limit: Some(2),
            offset: None,
            ..query(None, Vec::new())
        })
        .expect("first page");
    let second = core
        .list_articles(&ArticleQuery {
            limit: Some(2),
            offset: Some(2),
            ..query(None, Vec::new())
        })
        .expect("second page");

    assert_eq!(first.items.len(), 2);
    assert_eq!(second.items.len(), 1);
    let first_ids: Vec<&str> = first.items.iter().map(|row| row.id.as_str()).collect();
    assert!(
        !second
            .items
            .iter()
            .any(|row| first_ids.contains(&row.id.as_str()))
    );
}
