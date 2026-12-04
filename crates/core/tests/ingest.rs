#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;

use feedora_core::{ArticleQuery, ArticleView, Core};
use feedora_db::Database;
use feedora_db::repo;
use feedora_shared::AppErrorCode;

const RSS: &str = r#"<?xml version="1.0"?>
<rss version="2.0"><channel>
  <title>Test feed</title><link>https://example.com</link>
  <item><title>First post</title><link>https://example.com/1</link><guid>1</guid>
    <pubDate>Mon, 30 Nov 2026 12:00:00 GMT</pubDate>
    <description>&lt;p&gt;Summary one&lt;/p&gt;</description></item>
  <item><title>Second post</title><link>https://example.com/2</link><guid>2</guid>
    <pubDate>Sun, 29 Nov 2026 12:00:00 GMT</pubDate>
    <description>Summary two</description></item>
</channel></rss>"#;

fn setup() -> Core {
    setup_with(&[("f1", "https://example.com/rss")])
}

fn setup_with(feeds: &[(&str, &str)]) -> Core {
    let db = Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    db.with_conn(|conn| {
        for (id, url) in feeds {
            repo::feeds::insert(
                conn,
                &repo::NewFeed {
                    id: (*id).into(),
                    url: (*url).into(),
                    url_normalized: (*url).into(),
                    site_url: Some("https://example.com".into()),
                    title: "Test feed".into(),
                    description: None,
                    icon_url: None,
                    feed_type: "rss".into(),
                    created_at: "2026-11-30T00:00:00.000Z".into(),
                },
            )?;
        }
        Ok(())
    })
    .expect("insert feed");
    Core::new(Arc::new(db)).expect("core")
}

fn all(core: &Core) -> feedora_core::ArticleListResult {
    core.list_articles(&ArticleQuery {
        view: ArticleView::All,
        feed_id: None,
        category_id: None,
        tag_ids: Vec::new(),
        ungrouped: false,
        limit: None,
        offset: None,
    })
    .expect("list")
}

fn parse() -> feedora_feed::ParsedFeed {
    feedora_feed::parse_feed(RSS.as_bytes(), Some("application/rss+xml"), None).expect("parse")
}

#[test]
fn ingest_is_idempotent_and_counts_unread() {
    let core = setup();
    let parsed = parse();

    assert_eq!(core.ingest("f1", &parsed).expect("first ingest"), 2);
    assert_eq!(
        core.ingest("f1", &parsed).expect("second ingest"),
        0,
        "re-ingesting the same feed should not add rows"
    );

    let result = core
        .list_articles(&ArticleQuery {
            view: ArticleView::All,
            feed_id: None,
            category_id: None,
            tag_ids: Vec::new(),
            ungrouped: false,
            limit: None,
            offset: None,
        })
        .expect("list");
    assert_eq!(result.items.len(), 2);
    assert_eq!(result.counts.as_ref().expect("counts").unread, 2);
    assert_eq!(result.items[0].title, "First post");
    assert_eq!(result.items[0].feed_title.as_deref(), Some("Test feed"));
}

#[test]
fn read_state_is_reflected_in_counts_and_filters() {
    let core = setup();
    core.ingest("f1", &parse()).expect("ingest");

    let all = core
        .list_articles(&ArticleQuery {
            view: ArticleView::All,
            feed_id: None,
            category_id: None,
            tag_ids: Vec::new(),
            ungrouped: false,
            limit: None,
            offset: None,
        })
        .expect("list");
    let first_id = all.items[0].id.clone();

    core.set_read(&first_id, true).expect("mark read");
    core.set_starred(&first_id, true).expect("star");

    let unread = core
        .list_articles(&ArticleQuery {
            view: ArticleView::Unread,
            feed_id: None,
            category_id: None,
            tag_ids: Vec::new(),
            ungrouped: false,
            limit: None,
            offset: None,
        })
        .expect("unread list");
    assert_eq!(unread.items.len(), 1);
    assert_eq!(unread.counts.as_ref().expect("counts").unread, 1);
    assert_eq!(unread.counts.as_ref().expect("counts").starred, 1);

    let starred = core
        .list_articles(&ArticleQuery {
            view: ArticleView::Starred,
            feed_id: None,
            category_id: None,
            tag_ids: Vec::new(),
            ungrouped: false,
            limit: None,
            offset: None,
        })
        .expect("starred list");
    assert_eq!(starred.items.len(), 1);

    core.set_read(&first_id, false).expect("unmark read");
    let unread = core
        .list_articles(&ArticleQuery {
            view: ArticleView::Unread,
            feed_id: None,
            category_id: None,
            tag_ids: Vec::new(),
            ungrouped: false,
            limit: None,
            offset: None,
        })
        .expect("unread list");
    assert_eq!(unread.items.len(), 2);
    assert_eq!(unread.counts.as_ref().expect("counts").starred, 1);
}

#[test]
fn cross_feed_duplicates_share_one_article() {
    let core = setup();
    core.db()
        .with_conn(|conn| {
            repo::feeds::insert(
                conn,
                &repo::NewFeed {
                    id: "f2".into(),
                    url: "https://other.example/rss".into(),
                    url_normalized: "https://other.example/rss".into(),
                    site_url: None,
                    title: "Another source".into(),
                    description: None,
                    icon_url: None,
                    feed_type: "rss".into(),
                    created_at: "2026-11-30T00:00:00.000Z".into(),
                },
            )
        })
        .expect("insert second feed");

    core.ingest("f1", &parse()).expect("ingest f1");
    core.ingest("f2", &parse()).expect("ingest f2");

    let result = core
        .list_articles(&ArticleQuery {
            view: ArticleView::All,
            feed_id: None,
            category_id: None,
            tag_ids: Vec::new(),
            ungrouped: false,
            limit: None,
            offset: None,
        })
        .expect("list");
    assert_eq!(result.items.len(), 2);
}

#[test]
fn missing_article_returns_not_found() {
    let core = setup();
    let error = core.set_read("nope", true).expect_err("should not succeed");
    assert_eq!(error.code, AppErrorCode::NotFound);
    assert!(core.get_article("nope", false).is_err());
}

#[test]
fn mark_all_read_scoped_to_feed() {
    let core = setup();
    core.ingest("f1", &parse()).expect("ingest");
    assert_eq!(
        core.mark_all_read(Some("f1"), None, &[])
            .expect("mark all read"),
        2
    );
    assert_eq!(core.counts().expect("counts").unread, 0);
}

#[test]
fn removing_a_feed_clears_its_articles() {
    let core = setup();
    core.ingest("f1", &parse()).expect("ingest");
    assert_eq!(all(&core).items.len(), 2);

    core.remove_feed("f1").expect("remove feed");

    let after = all(&core);
    assert!(
        after.items.is_empty(),
        "articles of a removed feed must disappear from every view"
    );
    assert_eq!(after.counts.as_ref().expect("counts").unread, 0);
    assert_eq!(after.counts.as_ref().expect("counts").total, 0);
}

#[test]
fn removing_one_feed_keeps_articles_shared_with_another() {
    let core = setup_with(&[
        ("f1", "https://example.com/rss"),
        ("f2", "https://mirror.example.com/rss"),
    ]);
    core.ingest("f1", &parse()).expect("ingest f1");
    core.ingest("f2", &parse()).expect("ingest f2");

    core.remove_feed("f1").expect("remove feed");

    let after = all(&core);
    assert_eq!(
        after.items.len(),
        2,
        "another feed still references the article, so it must stay"
    );
    assert_eq!(after.items[0].feed_id.as_deref(), Some("f2"));
    assert_eq!(after.counts.as_ref().expect("counts").total, 2);
}

fn entry(guid: &str, url: &str, content_html: Option<&str>) -> feedora_feed::ParsedEntry {
    feedora_feed::ParsedEntry {
        entry_key: format!("g:{guid}"),
        guid: Some(guid.to_string()),
        url: Some(url.to_string()),
        title: format!("Post {guid}"),
        summary: Some("An excerpt".to_string()),
        author: None,
        published_at: Some("2026-11-30T12:00:00.000Z".to_string()),
        content_html: content_html.map(str::to_string),
        image_url: None,
    }
}

fn feed_of(entries: Vec<feedora_feed::ParsedEntry>) -> feedora_feed::ParsedFeed {
    feedora_feed::ParsedFeed {
        title: "Test feed".into(),
        site_url: None,
        description: None,
        icon_url: None,
        kind: feedora_feed::FeedKind::Rss,
        entries,
    }
}

fn body_of(core: &Core, url: &str) -> Option<String> {
    let row = all(core)
        .items
        .into_iter()
        .find(|row| row.url.as_deref() == Some(url))
        .expect("article row");
    core.get_article(&row.id, false)
        .expect("detail")
        .content_html
}

#[test]
fn a_teaser_from_another_feed_never_shortens_the_body() {
    let core = setup_with(&[
        ("f1", "https://example.com/rss"),
        ("f2", "https://mirror.example.com/rss"),
    ]);
    let full = format!("<p>{}</p>", "the whole article, word by word. ".repeat(40));
    let teaser = "<p>Read more at the site.</p>";

    // The full text arrives first, from the site's own feed.
    core.ingest(
        "f1",
        &feed_of(vec![entry("1", "https://example.com/1", Some(&full))]),
    )
    .expect("ingest full");
    // Then an aggregator that only carries a teaser, under the same link.
    core.ingest(
        "f2",
        &feed_of(vec![entry(
            "mirror-1",
            "https://example.com/1",
            Some(teaser),
        )]),
    )
    .expect("ingest teaser");

    let body = body_of(&core, "https://example.com/1").expect("body");
    assert!(
        body.contains("word by word"),
        "the teaser replaced the full text: {body}"
    );
}

#[test]
fn a_feed_that_fills_in_an_excerpt_upgrades_the_body() {
    let core = setup_with(&[("f1", "https://example.com/rss")]);
    let first = feed_of(vec![entry("1", "https://example.com/1", None)]);
    assert_eq!(core.ingest("f1", &first).expect("ingest excerpt"), 1);
    assert!(
        body_of(&core, "https://example.com/1").is_none(),
        "the first fetch carried no body"
    );

    // The same entry key arrives again, now with content the site added later.
    let full = format!("<p>{}</p>", "the finished article. ".repeat(30));
    let second = feed_of(vec![entry("1", "https://example.com/1", Some(&full))]);
    assert_eq!(
        core.ingest("f1", &second).expect("ingest full"),
        0,
        "no new article, only a better body"
    );

    let body = body_of(&core, "https://example.com/1").expect("body");
    assert!(
        body.contains("the finished article"),
        "the excerpt was never replaced: {body}"
    );
}

#[test]
fn a_purge_lets_the_entries_back() {
    let core = setup();
    core.ingest("f1", &parse()).expect("ingest");
    let purged = core.purge_unstarred_articles().expect("purge");
    assert_eq!(purged.removed, 2);
    assert!(all(&core).items.is_empty());

    // A clear is the reader asking for space, not a blacklist of the feed's current
    // window: the cap is what keeps the refill bounded, and it remembers on its own.
    assert_eq!(
        core.ingest("f1", &parse()).expect("re-ingest after purge"),
        2,
        "a refresh after a clear must rebuild the library"
    );
    assert_eq!(all(&core).items.len(), 2);
}
