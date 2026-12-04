pub mod articles;
pub mod body_attempts;
pub mod categories;
pub mod entries;
pub mod evicted;
pub mod feeds;
pub mod logs;
pub mod reading;
pub mod settings;
pub mod storage;
pub mod summaries;
pub mod tags;

pub use articles::{
    ArticleDetail, ArticleRow, ArticleSummaryView, ContentStats, ListFilter, NewArticle,
};
pub use categories::CategoryRow;
pub use entries::NewEntry;
pub use feeds::{FeedFetchFailure, FeedFetchSuccess, FeedRow, NewFeed};
pub use tags::TagRow;

use feedora_shared::{AppError, AppResult};
use rusqlite::Error;

/// Application-generated ids only (`AGENTS.md` §6): the row helpers never let SQLite
/// invent one.
pub(crate) fn new_id() -> String {
    feedora_shared::new_id()
}

pub(crate) fn db_error(source: Error) -> AppError {
    crate::db_error("Database read/write failed")(source)
}

/// SQLite sees an id set as one JSON array parameter, which keeps the query
/// text static (`json_each` is part of bundled SQLite).
pub(crate) fn json_ids(ids: &[String]) -> AppResult<Option<String>> {
    if ids.is_empty() {
        return Ok(None);
    }
    serde_json::to_string(ids)
        .map(Some)
        .map_err(|cause| AppError::internal("Could not filter by tag").with_source(cause))
}

#[cfg(test)]
pub(crate) fn test_db() -> crate::Database {
    let db = crate::Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    db
}
