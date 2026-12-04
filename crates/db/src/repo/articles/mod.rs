mod read;
mod write;

use serde::Serialize;

pub use read::{counts, exists, get, list, per_feed_unread, unread_in_feed};
pub use write::{ContentStats, content_stats, insert_or_get, prune_orphans, save_content};

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ArticleRow {
    pub id: String,
    pub url: Option<String>,
    pub title: String,
    pub author: Option<String>,
    pub summary: Option<String>,
    pub image_url: Option<String>,
    pub site_name: Option<String>,
    pub published_at: Option<String>,
    pub first_seen_at: String,
    pub is_read: bool,
    pub is_starred: bool,
    pub feed_id: Option<String>,
    pub feed_title: Option<String>,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ArticleDetail {
    #[serde(flatten)]
    pub article: ArticleRow,
    pub content_html: Option<String>,
    pub content_source: Option<String>,
    pub word_count: Option<i32>,
    /// Extractive summary of the body, when the reader asked for one. Named apart
    /// from the row's `summary` (the feed's own excerpt) on purpose: flattening
    /// would otherwise put two different things under one key.
    pub digest: Option<ArticleSummaryView>,
    /// Set by the core, not by this repository: true when a body fetch is expected
    /// to land later, so the reader can show the excerpt instead of a spinner.
    pub body_pending: bool,
    /// Set by the core, not by this repository: true when the feed shipped no body
    /// and no page can supply one either (the row has no link, or the link is a
    /// login wall). The feed's own excerpt is then the whole text this app will ever
    /// have, so the reader shows it as the body instead of offering a fetch.
    pub excerpt_only: bool,
    /// Where this reader stopped last time, 0..1 of the body's scrollable height.
    /// A detail field and not a row field: the list never needs it, and the reader
    /// is the only writer.
    pub scroll_ratio: f64,
}

/// One extractive summary, as the reader receives it and as it is cached.
#[derive(Debug, Clone, PartialEq, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ArticleSummaryView {
    pub text: String,
    pub sentences: Vec<String>,
    pub language: String,
    pub sentence_count: i32,
    pub summary_sentence_count: i32,
    /// Version stamp (`textrank-v1`), also the cache key: bump it to invalidate.
    pub algorithm: String,
    /// Milliseconds spent computing this text; `0` when it came from the cache.
    pub processing_time_ms: i32,
}

pub struct NewArticle {
    pub id: String,
    pub url: Option<String>,
    pub canonical_url_hash: Option<String>,
    pub title: String,
    pub author: Option<String>,
    pub summary: Option<String>,
    pub image_url: Option<String>,
    pub site_name: Option<String>,
    pub published_at: Option<String>,
    pub first_seen_at: String,
}

#[derive(Debug, Clone, Default)]
pub struct ListFilter {
    pub unread_only: bool,
    pub starred_only: bool,
    pub feed_id: Option<String>,
    pub category_id: Option<String>,
    pub tag_ids: Vec<String>,
    pub ungrouped_only: bool,
    pub limit: i64,
    pub offset: i64,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Counts {
    pub unread: i32,
    pub starred: i32,
    pub total: i32,
}

/// Library-wide unread per feed. Kept out of `Counts` on purpose: the article list
/// needs only the three scalars, and shipping this over IPC cost a full scan the UI
/// never read.
#[derive(Debug, Clone)]
pub struct FeedCount {
    pub feed_id: String,
    pub unread: i32,
}
