//! Entry ids that do not change between two fetches of the same feed.
//!
//! feed-rs fills a missing entry id from the first `<link>` plus the title, which is
//! stable, and from `Uuid::new_v4()` when the entry has no link either — which is
//! not. That id is part of the entry key the store dedupes on, so an entry without a
//! link would be stored again as a new article on every single refresh.
//!
//! This generator is the fix. The link case is delegated to feed-rs' own function,
//! so ids (and therefore the stored keys) of feeds that already work do not move;
//! the rest are a hash of what the entry does have.
//!
//! Two entries of one feed with no link and the same title collapse into one key.
//! That is the intended trade: nothing else distinguishes them, and a duplicate row
//! on every refresh is worse than a missing twin.

use feed_rs::model::{Link, Text};
use feedora_shared::sha256_hex;

pub fn stable_id(links: &[Link], title: &Option<Text>, uri: Option<&str>) -> String {
    if let Some(link) = links.first() {
        return feed_rs::parser::generate_id_from_link_and_title(link, title);
    }
    let mut seed = String::from(uri.unwrap_or_default());
    seed.push('|');
    if let Some(title) = title {
        seed.push_str(&title.content);
    }
    sha256_hex(&seed)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `Text` has no public constructor, so the title cases go through `parse_feed`
    /// (`crates/feed/tests/entry_keys.rs`); what is testable here is the branch that
    /// used to come out random.
    fn link(href: &str) -> Link {
        Link {
            href: href.to_string(),
            target: None,
            rel: None,
            media_type: None,
            href_lang: None,
            title: None,
            length: None,
        }
    }

    #[test]
    fn a_linked_entry_keeps_the_id_feed_rs_would_give_it() {
        let links = [link("https://e.com/1")];
        assert_eq!(
            stable_id(&links, &None, None),
            feed_rs::parser::generate_id_from_link_and_title(&links[0], &None)
        );
    }

    #[test]
    fn an_unlinked_entry_gets_the_same_id_every_time() {
        assert_eq!(stable_id(&[], &None, None), stable_id(&[], &None, None));
        assert_ne!(
            stable_id(&[], &None, None),
            stable_id(&[], &None, Some("https://e.com/feed"))
        );
    }
}
