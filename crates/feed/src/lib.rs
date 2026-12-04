#![deny(unsafe_code)]

pub mod discover;
pub mod http;
pub mod icon;
pub mod parse;
pub mod repair;
mod ssrf;
mod stable_id;

pub use discover::{DiscoveredFeed, extract_feed_links, no_candidates, probe_candidates};
pub use http::{Conditional, FeedClient, FetchResponse, Fetched};
pub use icon::{IconLookup, SiteIcon, extract_icon_links, fetch_site_icon, sniff_image_mime};
pub use parse::{FeedKind, ParsedEntry, ParsedFeed, parse_feed};
pub use shared_types::{ENTRY_KEY_PREFIX_GUID, ENTRY_KEY_PREFIX_TITLE, ENTRY_KEY_PREFIX_URL};
pub use ssrf::ensure_public_url;

mod shared_types {
    pub const ENTRY_KEY_PREFIX_GUID: &str = "g:";
    pub const ENTRY_KEY_PREFIX_URL: &str = "u:";
    pub const ENTRY_KEY_PREFIX_TITLE: &str = "t:";
}
