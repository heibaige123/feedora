pub mod articles;
pub mod categories;
pub mod entries;
pub mod feeds;
pub mod logs;
pub mod reading;
pub mod tags;

pub use articles::{ArticleDetail, ArticleRow, ListFilter, NewArticle};
pub use categories::CategoryRow;
pub use entries::NewEntry;
pub use feeds::{FeedFetchFailure, FeedFetchSuccess, FeedRow, NewFeed};
pub use tags::TagRow;

use feedora_shared::AppError;
use rusqlite::Error;

pub(crate) fn db_error(source: Error) -> AppError {
    crate::db_error("Database read/write failed")(source)
}

#[cfg(test)]
pub(crate) fn test_db() -> crate::Database {
    let db = crate::Database::open_in_memory().expect("in-memory db");
    db.migrate().expect("migrate");
    db
}
