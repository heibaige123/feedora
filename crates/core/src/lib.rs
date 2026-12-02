#![deny(unsafe_code)]

pub mod icons;
pub mod opml;
pub mod refresh;
pub mod storage;
pub mod subscribe;
pub mod taxonomy;
pub mod types;

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use feedora_db::Database;
use feedora_db::repo;
use feedora_feed::FeedClient;
use feedora_shared::{AppError, AppResult, now_utc_iso};

pub use storage::{DEFAULT_STORAGE_LIMIT_BYTES, PurgeOutcome, StorageUsage};
pub use subscribe::{MAX_SUBSCRIBE_INPUT_LEN, validate_input};
pub use types::{
    AddResult, ArticleListResult, ArticleQuery, ArticleView, Candidate, CategorySummary,
    DiscoverResult, FeedSummary, RefreshResult, RefreshStatus, TagRef, TagSummary,
};

pub struct Core {
    db: Arc<Database>,
    pub(crate) http: FeedClient,
    icons: Option<icons::IconCache>,
    /// One eviction pass at a time: the refresh pool deletes in parallel otherwise.
    storage_lock: Mutex<()>,
}

impl Core {
    pub fn new(db: Arc<Database>) -> AppResult<Self> {
        Ok(Self {
            db,
            http: FeedClient::new()?,
            icons: None,
            storage_lock: Mutex::new(()),
        })
    }

    pub fn with_icon_dir(mut self, dir: impl Into<std::path::PathBuf>) -> Self {
        self.icons = Some(icons::IconCache::new(dir));
        self
    }

    pub fn db(&self) -> &Arc<Database> {
        &self.db
    }

    pub fn list_feeds(&self) -> AppResult<Vec<FeedSummary>> {
        let (feeds, links, unread) = self.db.with_conn(|conn| {
            Ok((
                repo::feeds::list(conn)?,
                repo::tags::links(conn)?,
                repo::articles::per_feed_unread(conn)?,
            ))
        })?;
        let unread: HashMap<String, i32> = unread
            .into_iter()
            .map(|count| (count.feed_id, count.unread))
            .collect();
        let mut tags_by_feed: HashMap<String, Vec<TagRef>> = HashMap::new();
        for (feed_id, tag) in links {
            tags_by_feed.entry(feed_id).or_default().push(TagRef {
                id: tag.id,
                name: tag.name,
            });
        }

        Ok(feeds
            .into_iter()
            .map(|feed| FeedSummary {
                unread: unread.get(&feed.id).copied().unwrap_or(0),
                tags: tags_by_feed.remove(&feed.id).unwrap_or_default(),
                feed,
            })
            .collect())
    }

    pub(crate) fn summary(&self, feed: repo::FeedRow) -> AppResult<FeedSummary> {
        let (unread, links) = self.db.with_conn(|conn| {
            Ok((
                repo::articles::per_feed_unread(conn)?,
                repo::tags::links(conn)?,
            ))
        })?;
        let unread = unread
            .iter()
            .find(|count| count.feed_id == feed.id)
            .map_or(0, |count| count.unread);
        let tags = links
            .into_iter()
            .filter(|(feed_id, _)| *feed_id == feed.id)
            .map(|(_, tag)| TagRef {
                id: tag.id,
                name: tag.name,
            })
            .collect();
        Ok(FeedSummary { unread, tags, feed })
    }

    pub fn remove_feed(&self, feed_id: &str) -> AppResult<()> {
        let removed = self.db.with_conn(|conn| {
            let removed = repo::feeds::delete(conn, feed_id)?;
            if removed == 0 {
                return Ok(0);
            }
            repo::articles::prune_orphans(conn)?;
            repo::tags::prune_orphans(conn)?;
            Ok(removed)
        })?;
        if removed == 0 {
            return Err(AppError::not_found("This feed no longer exists"));
        }
        if let Some(icons) = &self.icons {
            icons.remove(feed_id);
        }
        Ok(())
    }

    pub fn list_articles(&self, query: &ArticleQuery) -> AppResult<ArticleListResult> {
        let filter = repo::ListFilter {
            unread_only: query.view.unread_only(),
            starred_only: query.view.starred_only(),
            feed_id: query.feed_id.clone(),
            category_id: query.category_id.clone(),
            tag_ids: query.tag_ids.clone(),
            ungrouped_only: query.ungrouped,
            limit: i64::from(query.limit.unwrap_or(100).clamp(1, 200)),
            offset: i64::from(query.offset.unwrap_or(0).max(0)),
        };
        let items = self
            .db
            .with_conn(|conn| repo::articles::list(conn, &filter))?;
        // Pagination only appends rows: the counters are already on screen.
        let counts = if filter.offset == 0 {
            Some(self.db.with_conn(repo::articles::counts)?)
        } else {
            None
        };
        Ok(ArticleListResult { items, counts })
    }

    pub async fn get_article(&self, article_id: &str) -> AppResult<repo::ArticleDetail> {
        let detail = self
            .db
            .with_conn(|conn| repo::articles::get(conn, article_id))?
            .ok_or_else(|| AppError::not_found("This article no longer exists"))?;

        if detail.content_html.is_some() {
            return Ok(detail);
        }

        let Some(url) = detail.article.url.clone() else {
            return Ok(detail);
        };

        let Ok(page) = self.fetch_once(&url).await else {
            return Ok(detail);
        };
        let html = page.text();
        let Ok(extracted) = feedora_article::extract_readable(&html, &url) else {
            return Ok(detail);
        };

        let clean = feedora_article::sanitize_body(&extracted);
        if clean.trim().is_empty() {
            return Ok(detail);
        }
        let words = feedora_article::word_count(&feedora_article::to_plain_text(&clean));

        self.db.with_conn(|conn| {
            repo::articles::save_content(
                conn,
                article_id,
                &clean,
                "readability",
                words,
                &now_utc_iso(),
            )
        })?;

        let mut detail = detail;
        detail.content_html = Some(clean);
        detail.content_source = Some("readability".to_string());
        detail.word_count = Some(words);
        Ok(detail)
    }

    pub fn set_read(&self, article_id: &str, is_read: bool) -> AppResult<()> {
        self.db.with_conn(|conn| {
            if !repo::articles::exists(conn, article_id)? {
                return Err(AppError::not_found("This article no longer exists"));
            }
            repo::reading::set_read(conn, article_id, is_read, &now_utc_iso())
        })
    }

    pub fn set_starred(&self, article_id: &str, is_starred: bool) -> AppResult<()> {
        self.db.with_conn(|conn| {
            if !repo::articles::exists(conn, article_id)? {
                return Err(AppError::not_found("This article no longer exists"));
            }
            repo::reading::set_starred(conn, article_id, is_starred, &now_utc_iso())
        })
    }

    // The three scopes are mutually exclusive; all empty means the whole library,
    // so callers must always pass the scope they actually own.
    pub fn mark_all_read(
        &self,
        feed_id: Option<&str>,
        category_id: Option<&str>,
        tag_ids: &[String],
    ) -> AppResult<usize> {
        self.db.with_conn(|conn| {
            repo::reading::mark_all_read(
                conn,
                repo::reading::MarkAllScope {
                    feed_id,
                    category_id,
                    tag_ids,
                },
                &now_utc_iso(),
            )
        })
    }

    pub fn prune_logs(&self, keep_per_feed: i64) -> AppResult<usize> {
        self.db
            .with_conn(|conn| repo::logs::prune(conn, keep_per_feed))
    }

    pub fn counts(&self) -> AppResult<feedora_db::repo::articles::Counts> {
        self.db.with_conn(repo::articles::counts)
    }

    pub fn per_feed_unread(&self) -> AppResult<Vec<repo::articles::FeedCount>> {
        self.db.with_conn(repo::articles::per_feed_unread)
    }
}

pub fn ensure_external_url(input: &str) -> AppResult<String> {
    Ok(feedora_feed::ensure_public_url(input)?.to_string())
}

pub(crate) fn next_fetch_at(interval_minutes: i64) -> String {
    feedora_shared::iso_after_minutes(interval_minutes.clamp(5, 24 * 60))
}
