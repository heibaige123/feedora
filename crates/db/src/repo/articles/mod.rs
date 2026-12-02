mod read;
mod write;

use serde::Serialize;

pub use read::{counts, exists, get, list, per_feed_unread};
pub use write::{has_extracted_content, insert_or_get, prune_orphans, save_content};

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
