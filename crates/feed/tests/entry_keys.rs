#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use feedora_feed::parse_feed;

/// An entry with no `<guid>` and no `<link>` is the case feed-rs answers with a
/// random UUID. The key is what the store dedupes on, so it has to come out the same
/// on the next fetch or every refresh stores the item again.
const NO_LINK_RSS: &str = r#"<?xml version="1.0"?>
<rss version="2.0"><channel>
  <title>Linkless</title>
  <item><title>Quote one</title><description>first</description></item>
  <item><title>Quote two</title><description>second</description></item>
  <item><description>no title at all</description></item>
</channel></rss>"#;

fn keys(xml: &str) -> Vec<String> {
    parse_feed(xml.as_bytes(), Some("application/rss+xml"), None)
        .expect("the fixture must parse")
        .entries
        .iter()
        .map(|entry| entry.entry_key.clone())
        .collect()
}

#[test]
fn keys_of_a_linkless_feed_are_the_same_on_every_fetch() {
    assert_eq!(keys(NO_LINK_RSS), keys(NO_LINK_RSS));
}

#[test]
fn two_linkless_entries_do_not_share_a_key() {
    let keys = keys(NO_LINK_RSS);
    assert_eq!(keys.len(), 3);
    assert_ne!(keys[0], keys[1], "different titles must not collapse");
}
