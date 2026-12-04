#![deny(unsafe_code)]

pub mod body;
pub mod icons;
pub mod opml;
pub mod refresh;
pub mod storage;
pub mod subscribe;
pub mod summary;
pub mod taxonomy;
pub mod types;

use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::AtomicBool;

use dashmap::DashSet;
use parking_lot::Mutex;

use feedora_db::Database;
use feedora_db::repo;
use feedora_feed::FeedClient;
use feedora_shared::{AppError, AppResult, now_utc_iso};

use crate::body::body_is_unreachable;

pub use body::{BodyEvent, BodyFetched, BodyListener};
pub use refresh::RefreshListener;
pub use storage::{DEFAULT_STORAGE_LIMIT_BYTES, PurgeOutcome, StorageUsage};
pub use subscribe::{MAX_SUBSCRIBE_INPUT_LEN, validate_input};
pub use types::{
    AddResult, ArticleListResult, ArticleQuery, ArticleView, Candidate, CategorySummary,
    DiscoverResult, FeedSummary, RefreshProgress, RefreshResult, RefreshStatus, TagRef, TagSummary,
};

/// "The article set changed" notification. The shell turns it into one debounced
/// tray count; core itself stays free of UI knowledge.
pub type ChangeListener = Arc<dyn Fn() + Send + Sync>;

pub struct Core {
    db: Arc<Database>,
    pub(crate) http: FeedClient,
    icons: Option<icons::IconCache>,
    /// One eviction pass at a time: the refresh pool deletes in parallel otherwise.
    storage_lock: Mutex<()>,
    /// One full refresh at a time: the window, the tray and an agent all ask for it.
    refresh_in_flight: AtomicBool,
    on_change: Mutex<Option<ChangeListener>>,
    /// Articles whose body is being fetched right now; the prefetch and the open
    /// path must not race on the same page.
    bodies_in_flight: DashSet<String>,
    on_body: Mutex<Option<BodyListener>>,
    pub(crate) on_refresh: Mutex<Option<RefreshListener>>,
}

impl Core {
    pub fn new(db: Arc<Database>) -> AppResult<Self> {
        Ok(Self {
            db,
            http: FeedClient::new()?,
            icons: None,
            storage_lock: Mutex::new(()),
            refresh_in_flight: AtomicBool::new(false),
            on_change: Mutex::new(None),
            bodies_in_flight: DashSet::new(),
            on_body: Mutex::new(None),
            on_refresh: Mutex::new(None),
        })
    }

    /// Registers the one listener that cares about writes (today: the menu-bar badge).
    pub fn observe_changes(&self, listener: ChangeListener) {
        *self.on_change.lock() = Some(listener);
    }

    pub(crate) fn notify_changes(&self) {
        let listener = self.on_change.lock().clone();
        if let Some(listener) = listener {
            listener();
        }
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
        // One feed in, one feed's numbers out: the list-wide queries would charge
        // this call for every other feed in the library.
        let (unread, tags) = self.db.with_conn(|conn| {
            Ok((
                repo::articles::unread_in_feed(conn, &feed.id)?,
                repo::tags::of_feed(conn, &feed.id)?,
            ))
        })?;
        let tags = tags
            .into_iter()
            .map(|tag| TagRef {
                id: tag.id,
                name: tag.name,
            })
            .collect();
        Ok(FeedSummary { unread, tags, feed })
    }

    pub fn remove_feed(&self, feed_id: &str) -> AppResult<()> {
        let removed = self.db.with_conn(|conn| {
            // One transaction: a crash between the delete and the prune would keep
            // the feed's articles in the library with nothing pointing at them.
            let tx = conn.unchecked_transaction().map_err(|source| {
                AppError::database("Could not start a database transaction").with_source(source)
            })?;
            let removed = repo::feeds::delete(&tx, feed_id)?;
            if removed == 0 {
                return Ok(0);
            }
            repo::articles::prune_orphans(&tx)?;
            repo::tags::prune_orphans(&tx)?;
            tx.commit().map_err(|source| {
                AppError::database("Could not commit the database transaction").with_source(source)
            })?;
            Ok(removed)
        })?;
        if removed == 0 {
            return Err(AppError::not_found("This feed no longer exists"));
        }
        if let Some(icons) = &self.icons {
            icons.remove(feed_id);
        }
        self.notify_changes();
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

    /// Loads one article from the database, never from the network. A body that is
    /// still worth fetching comes back with `body_pending` set, so the window renders
    /// the feed's excerpt at once and receives the text through [`BodyEvent`].
    /// `include_summary` decides whether the extractive digest is attached: it is
    /// cached, but never computed for a reader that hides it.
    pub fn get_article(
        &self,
        article_id: &str,
        include_summary: bool,
    ) -> AppResult<repo::ArticleDetail> {
        let mut detail = self
            .db
            .with_conn(|conn| repo::articles::get(conn, article_id))?
            .ok_or_else(|| AppError::not_found("This article no longer exists"))?;
        if include_summary {
            detail.digest = self.digest_for(&detail);
        }
        detail.body_pending = self.body_pending(&detail)?;
        // A feed that ships only a teaser for a page this app will never fetch has
        // said all it is going to say: the excerpt is the body.
        detail.excerpt_only = detail.content_html.is_none() && body_is_unreachable(&detail);
        Ok(detail)
    }

    /// The agent-facing form: waits for the body, because a caller with no window has
    /// nowhere to receive the event and nothing else to show in the meantime.
    pub async fn get_article_with_body(
        &self,
        article_id: &str,
        include_summary: bool,
    ) -> AppResult<repo::ArticleDetail> {
        if let Err(error) = self.ensure_body(article_id).await {
            tracing::warn!(error = %error.message, article_id, "could not load an article");
        }
        self.get_article(article_id, include_summary)
    }

    /// Best effort by design: a summary that cannot be built is not a broken
    /// article, so the reader still gets its body.
    fn digest_for(&self, detail: &repo::ArticleDetail) -> Option<repo::ArticleSummaryView> {
        let html = detail.content_html.as_deref()?;
        // jieba + TextRank are CPU-bound, exactly like the sanitising a refresh does:
        // computing them in place holds a Tokio worker for as long as the article is
        // long, and every other command that lands on it waits.
        let computed = crate::cpu_bound(|| {
            summary::cached_or_compute(&self.db, &detail.article.id, &detail.article.title, html)
        });
        match computed {
            Ok(view) if !view.sentences.is_empty() => Some(view),
            Ok(_) => None,
            Err(error) => {
                tracing::warn!(%error, "could not build an article summary");
                None
            }
        }
    }

    /// Recomputes a digest even when the cache matches: the reader's "regenerate"
    /// action, and the only path that ignores the hashes on purpose.
    pub fn regenerate_summary(&self, article_id: &str) -> AppResult<repo::ArticleSummaryView> {
        let detail = self
            .db
            .with_conn(|conn| repo::articles::get(conn, article_id))?
            .ok_or_else(|| AppError::not_found("This article no longer exists"))?;
        let Some(html) = detail.content_html.as_deref() else {
            return Err(AppError::invalid_input(
                "This article has no body to summarize yet",
            ));
        };
        crate::cpu_bound(|| summary::regenerate(&self.db, article_id, &detail.article.title, html))
    }

    /// Batch form of [`Self::get_article`]'s digest: an id with no body or no
    /// prose comes back with `summary: None` instead of failing the whole call.
    pub fn summarize_many(
        &self,
        article_ids: &[String],
    ) -> AppResult<Vec<types::ArticleSummaryEntry>> {
        let mut out = Vec::with_capacity(article_ids.len().min(types::MAX_SUMMARY_BATCH));
        for article_id in article_ids.iter().take(types::MAX_SUMMARY_BATCH) {
            let detail = self
                .db
                .with_conn(|conn| repo::articles::get(conn, article_id))?;
            let digest = detail.as_ref().and_then(|detail| self.digest_for(detail));
            out.push(types::ArticleSummaryEntry {
                article_id: article_id.clone(),
                summary: digest,
            });
        }
        Ok(out)
    }

    pub fn set_read(&self, article_id: &str, is_read: bool) -> AppResult<()> {
        self.db.with_conn(|conn| {
            if !repo::articles::exists(conn, article_id)? {
                return Err(AppError::not_found("This article no longer exists"));
            }
            repo::reading::set_read(conn, article_id, is_read, &now_utc_iso())
        })?;
        self.notify_changes();
        Ok(())
    }

    pub fn set_starred(&self, article_id: &str, is_starred: bool) -> AppResult<()> {
        self.db.with_conn(|conn| {
            if !repo::articles::exists(conn, article_id)? {
                return Err(AppError::not_found("This article no longer exists"));
            }
            repo::reading::set_starred(conn, article_id, is_starred, &now_utc_iso())
        })
    }

    /// Where the reader stopped, and that it was just opened. Deliberately silent: a
    /// position is not a list change, so it must not wake the sidebar, the tray or the
    /// change feed the way a read/star write does.
    pub fn set_position(&self, article_id: &str, ratio: f64) -> AppResult<()> {
        self.db.with_conn(|conn| {
            if !repo::articles::exists(conn, article_id)? {
                return Err(AppError::not_found("This article no longer exists"));
            }
            repo::reading::set_position(conn, article_id, ratio, &now_utc_iso())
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
        let changed = self.db.with_conn(|conn| {
            repo::reading::mark_all_read(
                conn,
                repo::reading::MarkAllScope {
                    feed_id,
                    category_id,
                    tag_ids,
                },
                &now_utc_iso(),
            )
        })?;
        if changed > 0 {
            self.notify_changes();
        }
        Ok(changed)
    }

    pub fn prune_logs(&self, keep_per_feed: i64) -> AppResult<usize> {
        self.db
            .with_conn(|conn| repo::logs::prune(conn, keep_per_feed))
    }

    pub fn counts(&self) -> AppResult<feedora_db::repo::articles::Counts> {
        self.db.with_conn(repo::articles::counts)
    }

    /// Agent writes are off until the reader turns them on: `AGENTS.md` §6 promises
    /// "read-only by default", and this key is the switch the settings panel flips.
    pub fn agent_writes_allowed(&self) -> AppResult<bool> {
        let raw = self
            .db
            .with_conn(|conn| repo::settings::get(conn, AGENT_WRITES_KEY))?;
        Ok(raw.as_deref() == Some("1"))
    }

    pub fn set_agent_writes_allowed(&self, allowed: bool) -> AppResult<bool> {
        let value = if allowed { "1" } else { "0" };
        self.db
            .with_conn(|conn| repo::settings::set(conn, AGENT_WRITES_KEY, value))?;
        Ok(allowed)
    }

    pub fn per_feed_unread(&self) -> AppResult<Vec<repo::articles::FeedCount>> {
        self.db.with_conn(repo::articles::per_feed_unread)
    }
}

pub fn ensure_external_url(input: &str) -> AppResult<String> {
    Ok(feedora_feed::ensure_public_url(input)?.to_string())
}

/// Runs CPU-bound work (sanitising, text extraction) off the async worker.
///
/// An async IPC command and the refresh pool both run on Tokio workers, and a batch
/// refresh that sanitises a few hundred entries in place keeps that worker from
/// answering anything else. `block_in_place` hands the remaining tasks to another
/// worker; outside a multi-threaded runtime (unit tests, a plain thread) there is
/// nothing to hand off, so the work simply runs here.
pub(crate) fn cpu_bound<T>(work: impl FnOnce() -> T) -> T {
    match tokio::runtime::Handle::try_current() {
        Ok(handle) if handle.runtime_flavor() == tokio::runtime::RuntimeFlavor::MultiThread => {
            tokio::task::block_in_place(work)
        }
        _ => work(),
    }
}

/// The settings key behind [`Core::agent_writes_allowed`].
const AGENT_WRITES_KEY: &str = "agent_writes_allowed";
