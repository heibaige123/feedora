use std::sync::MutexGuard;

use feedora_db::repo;
use feedora_shared::{AppError, AppResult, now_utc_iso};
use serde::Serialize;

use crate::Core;

/// A local library of full-text articles is a few hundred MB; 200 MB covers
/// roughly ten thousand of them before anything has to go.
pub const DEFAULT_STORAGE_LIMIT_BYTES: i64 = 200 * 1024 * 1024;
pub const MIN_STORAGE_LIMIT_BYTES: i64 = 10 * 1024 * 1024;
pub const MAX_STORAGE_LIMIT_BYTES: i64 = 20 * 1024 * 1024 * 1024;

const SETTINGS_KEY: &str = "storage_limit_bytes";
/// One eviction step has to be worth re-reading the paging PRAGMAs.
const EVICT_BATCH: i64 = 200;
/// `VACUUM` rewrites the whole file, so freed pages wait until they are a meaningful
/// share of it (or a flat floor for small libraries). Rewriting 200 MB after every
/// 8 MB of new bodies is about 25x write amplification for no benefit.
const VACUUM_THRESHOLD_FRACTION: i64 = 8;
const VACUUM_THRESHOLD_MIN_BYTES: i64 = 64 * 1024 * 1024;
/// How long an evicted entry stays remembered: long enough for a feed's window to move
/// past it, short enough that a reader who purges and later wants history back is not
/// blocked for good.
const EVICTED_RETENTION_DAYS: i64 = 30;

#[derive(Debug, Clone, Copy, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct StorageUsage {
    /// What the cap governs: SQLite live pages plus the icon cache. `f64` because
    /// specta refuses to export 64-bit integers to TypeScript; a byte count stays
    /// exact far beyond any library this app can hold.
    pub used_bytes: f64,
    /// The same number, split so the panel can say where it went.
    pub library_bytes: f64,
    pub icons_bytes: f64,
    /// Snapshots are the reader's undo points and are counted by number, not bytes:
    /// evicting articles to make room for them would be the wrong trade, so they are
    /// reported and left out of `used_bytes`.
    pub backups_bytes: f64,
    pub backup_count: i32,
    /// `None` means the cap is off and nothing is ever evicted.
    pub limit_bytes: Option<f64>,
    pub article_count: i32,
}

/// What a manual purge did, so the panel can say it out loud.
#[derive(Debug, Clone, Copy, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct PurgeOutcome {
    pub removed: i32,
    pub usage: StorageUsage,
}

impl Core {
    pub fn storage_usage(&self) -> AppResult<StorageUsage> {
        let usage = self.db.with_conn(repo::storage::usage)?;
        let counts = self.db.with_conn(repo::articles::counts)?;
        let icons = dir_bytes(self.icons.as_ref().map(|cache| cache.dir()));
        let (backups_bytes, backup_count) = self.backups_footprint();
        Ok(StorageUsage {
            used_bytes: (usage.live_bytes + icons) as f64,
            library_bytes: usage.live_bytes as f64,
            icons_bytes: icons as f64,
            backups_bytes: backups_bytes as f64,
            backup_count,
            limit_bytes: self.storage_limit()?.map(|bytes| bytes as f64),
            article_count: counts.total,
        })
    }

    /// Bytes and snapshot count of the backups folder. Unset (tests, mobile) is zero,
    /// not an error: the panel must still paint.
    fn backups_footprint(&self) -> (i64, i32) {
        let Some(dir) = self.backup_dir.as_deref() else {
            return (0, 0);
        };
        let Ok(entries) = std::fs::read_dir(dir) else {
            return (0, 0);
        };
        let mut bytes = 0;
        let mut count = 0;
        for entry in entries.flatten() {
            let Ok(meta) = entry.metadata() else { continue };
            if !meta.is_file() {
                continue;
            }
            bytes += meta.len() as i64;
            if entry.file_name().to_string_lossy().ends_with(".db") {
                count += 1;
            }
        }
        (bytes, count)
    }

    pub fn set_storage_limit(&self, limit: Option<i64>) -> AppResult<StorageUsage> {
        if let Some(bytes) = limit {
            validate_limit(bytes)?;
        }
        let stored = limit.unwrap_or(0).to_string();
        self.db
            .with_conn(|conn| repo::settings::set(conn, SETTINGS_KEY, &stored))?;
        self.enforce_storage_limit()?;
        self.storage_usage()
    }

    fn storage_limit(&self) -> AppResult<Option<i64>> {
        let raw = self
            .db
            .with_conn(|conn| repo::settings::get(conn, SETTINGS_KEY))?;
        Ok(match raw.as_deref().map(str::trim) {
            None | Some("") => Some(DEFAULT_STORAGE_LIMIT_BYTES),
            Some("0") => None,
            Some(text) => match text.parse::<i64>() {
                Ok(bytes) if bytes > 0 => Some(bytes),
                _ => Some(DEFAULT_STORAGE_LIMIT_BYTES),
            },
        })
    }

    /// Deletes the oldest unstarred articles until the library fits again. Called
    /// after a refresh that stored something, where the growth actually happens.
    pub fn enforce_storage_limit(&self) -> AppResult<i32> {
        let _guard = self.lock_storage();
        let Some(limit) = self.storage_limit()? else {
            return Ok(0);
        };

        let icons = dir_bytes(self.icons.as_ref().map(|cache| cache.dir()));
        let mut evicted = 0i32;
        while self.db.with_conn(repo::storage::usage)?.live_bytes + icons > limit {
            let removed = self.evict_batch(true)?;
            if removed == 0 {
                break;
            }
            evicted += removed;
        }

        if evicted > 0 {
            self.reclaim(limit)?;
            tracing::info!(evicted, limit, "evicted the oldest articles to fit the cap");
            self.notify_changes();
        }
        Ok(evicted)
    }

    /// Empties the library of everything the eviction rules may delete: every
    /// unstarred article, whatever the cap says. Feeds, groups and tags stay, and
    /// the pages are handed back to the disk in one rewrite instead of waiting for
    /// the threshold.
    ///
    /// Unlike a cap eviction, the entries are **not** remembered: the reader asked for
    /// the space, not for the feeds' current window to be blacklisted, so the next
    /// refresh refills the library. The cap is what keeps that bounded, and its own
    /// evictions still leave tombstones.
    pub fn purge_unstarred_articles(&self) -> AppResult<PurgeOutcome> {
        let _guard = self.lock_storage();
        let mut removed = 0i32;
        loop {
            let deleted = self.evict_batch(false)?;
            if deleted == 0 {
                break;
            }
            removed += deleted;
        }

        if removed > 0 {
            self.db.with_conn(repo::storage::vacuum)?;
            self.db.with_conn(repo::storage::checkpoint)?;
            self.notify_changes();
        }
        let usage = self.storage_usage()?;
        tracing::info!(
            removed,
            used = usage.used_bytes,
            "purged the unstarred library"
        );
        Ok(PurgeOutcome { removed, usage })
    }

    fn lock_storage(&self) -> MutexGuard<'_, ()> {
        self.storage_lock
            .lock()
            .unwrap_or_else(|poison| poison.into_inner())
    }

    /// `remember` decides whether the deleted (feed, entry key) pairs become
    /// tombstones: the cap must not re-store what it just took, a reader's clear must.
    fn evict_batch(&self, remember: bool) -> AppResult<i32> {
        let ids = self
            .db
            .with_conn(|conn| repo::storage::oldest_unstarred(conn, EVICT_BATCH))?;
        if ids.is_empty() {
            return Ok(0);
        }
        let now = now_utc_iso();
        let cutoff = evicted_cutoff();
        let removed = self.db.with_conn(|conn| {
            if remember {
                repo::storage::delete_articles(conn, &ids, &now, &cutoff)
            } else {
                repo::storage::clear_articles(conn, &ids)
            }
        })?;
        Ok(removed as i32)
    }

    /// Freed pages stay in the file until a `VACUUM` rewrites it, so the disk only
    /// shrinks once enough has accumulated — or once the file dwarfs the cap.
    fn reclaim(&self, limit: i64) -> AppResult<()> {
        let usage = self.db.with_conn(repo::storage::usage)?;
        let threshold = VACUUM_THRESHOLD_MIN_BYTES.max(limit / VACUUM_THRESHOLD_FRACTION);
        if usage.free_bytes < threshold {
            return Ok(());
        }
        self.db.with_conn(repo::storage::vacuum)?;
        self.db.with_conn(repo::storage::checkpoint)
    }
}

/// The bytes of the files directly inside `dir` (the icon cache and the backups
/// folder are both flat). A missing directory is 0: nothing has been written yet.
fn dir_bytes(dir: Option<&std::path::Path>) -> i64 {
    let Some(dir) = dir else {
        return 0;
    };
    let Ok(entries) = std::fs::read_dir(dir) else {
        return 0;
    };
    entries
        .flatten()
        .filter_map(|entry| entry.metadata().ok())
        .filter(|meta| meta.is_file())
        .map(|meta| meta.len() as i64)
        .sum()
}

fn validate_limit(bytes: i64) -> AppResult<()> {
    if (MIN_STORAGE_LIMIT_BYTES..=MAX_STORAGE_LIMIT_BYTES).contains(&bytes) {
        return Ok(());
    }
    Err(AppError::invalid_input(
        "The storage limit must be between 10 MB and 20 GB",
    ))
}

/// Entries evicted before this instant are forgotten and may be stored again.
pub(crate) fn evicted_cutoff() -> String {
    feedora_shared::iso_after_minutes(-EVICTED_RETENTION_DAYS * 24 * 60)
}
