use feedora_db::repo::articles::Counts;
use feedora_db::repo::{ArticleRow, FeedRow};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct FeedSummary {
    #[serde(flatten)]
    pub feed: FeedRow,
    pub unread: i32,
    pub tags: Vec<TagRef>,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct TagRef {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct CategorySummary {
    pub id: String,
    pub name: String,
    pub unread: i32,
    pub feed_count: i32,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct TagSummary {
    pub id: String,
    pub name: String,
    pub unread: i32,
    pub feed_count: i32,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub imported: i32,
    pub skipped: i32,
    pub groups_created: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, specta::Type)]
#[serde(rename_all = "snake_case")]
pub enum ArticleView {
    All,
    Unread,
    Starred,
}

impl ArticleView {
    pub fn unread_only(self) -> bool {
        matches!(self, ArticleView::Unread)
    }

    pub fn starred_only(self) -> bool {
        matches!(self, ArticleView::Starred)
    }
}

#[derive(Debug, Clone, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ArticleQuery {
    pub view: ArticleView,
    pub feed_id: Option<String>,
    pub category_id: Option<String>,
    pub tag_ids: Vec<String>,
    pub ungrouped: bool,
    pub limit: Option<i32>,
    pub offset: Option<i32>,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DiscoverResult {
    pub normalized_url: String,
    pub candidates: Vec<Candidate>,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    pub title: String,
    pub url: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct AddResult {
    pub feed: FeedSummary,
    pub already_existed: bool,
    pub new_articles: i32,
    pub warning: Option<String>,
}

/// One step of a batch refresh, for the list header's `3/10` and the row spinner.
///
/// `running` is what tells the two events apart: `true` when a feed starts, `false`
/// when it has finished (either way), so a feed that failed still clears its spinner.
#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct RefreshProgress {
    pub feed_id: String,
    /// How many feeds of this run have finished, including this one when `running`
    /// is false.
    pub done: i32,
    pub total: i32,
    pub running: bool,
}

impl RefreshProgress {
    pub fn step(feed_id: &str, done: i32, total: i32, running: bool) -> Self {
        Self {
            feed_id: feed_id.to_string(),
            done,
            total,
            running,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, specta::Type)]
#[serde(rename_all = "snake_case")]
pub enum RefreshStatus {
    Ok,
    NotModified,
    Error,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct RefreshResult {
    pub feed_id: String,
    pub status: RefreshStatus,
    pub new_articles: i32,
    pub total_entries: i32,
    pub duration_ms: i32,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ArticleListResult {
    pub items: Vec<ArticleRow>,
    pub counts: Option<Counts>,
}

/// Batch entry for `articles_summarize`: one row per requested id, with `summary`
/// missing when the article has no body or no prose to extract.
#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ArticleSummaryEntry {
    pub article_id: String,
    pub summary: Option<feedora_db::repo::ArticleSummaryView>,
}

/// A batch larger than this would spend seconds in the summarizer for no visible
/// gain; the caller can ask again for the rest.
pub const MAX_SUMMARY_BATCH: usize = 50;
