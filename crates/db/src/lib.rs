#![deny(unsafe_code)]

pub mod backup;
pub mod migrations;
pub mod repo;

mod content;

pub use migrations::{LATEST_VERSION, migrate, migrate as migrate_conn};

use std::path::Path;
use std::sync::{Mutex, MutexGuard};

use feedora_shared::{AppError, AppResult};
use rusqlite::Connection;
use serde::Serialize;

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DbStats {
    pub schema_version: u32,
    pub feed_count: i32,
    pub article_count: i32,
    pub page_count: i32,
    pub page_size: i32,
}

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn open(path: &Path) -> AppResult<Self> {
        if let Some(parent) = path.parent().filter(|dir| !dir.as_os_str().is_empty()) {
            std::fs::create_dir_all(parent).map_err(|source| {
                AppError::io("Could not create the database directory").with_source(source)
            })?;
        }

        let conn = Connection::open(path).map_err(db_error("Could not open the database file"))?;
        Self::from_conn(conn)
    }

    pub fn open_in_memory() -> AppResult<Self> {
        let conn = Connection::open_in_memory()
            .map_err(db_error("Could not create the in-memory database"))?;
        Self::from_conn(conn)
    }

    fn from_conn(conn: Connection) -> AppResult<Self> {
        configure(&conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn migrate(&self) -> AppResult<u32> {
        let conn = self.lock()?;
        let version = migrations::migrate(&conn)?;
        reclaim_freed_pages(&conn)?;
        Ok(version)
    }

    pub fn schema_version(&self) -> AppResult<u32> {
        let conn = self.lock()?;
        current_version(&conn)
    }

    pub fn stats(&self) -> AppResult<DbStats> {
        let conn = self.lock()?;
        Ok(DbStats {
            schema_version: current_version(&conn)?,
            feed_count: scalar(
                &conn,
                "SELECT count(*) FROM feeds",
                "Could not read database stats",
            )?,
            article_count: scalar(
                &conn,
                "SELECT count(*) FROM articles",
                "Could not read database stats",
            )?,
            page_count: scalar(
                &conn,
                "PRAGMA page_count",
                "Could not read database paging info",
            )?,
            page_size: scalar(
                &conn,
                "PRAGMA page_size",
                "Could not read database paging info",
            )?,
        })
    }

    pub fn with_conn<T>(&self, f: impl FnOnce(&Connection) -> AppResult<T>) -> AppResult<T> {
        let conn = self.lock()?;
        f(&conn)
    }

    pub fn snapshot(&self, destination: &Path) -> AppResult<()> {
        // VACUUM INTO writes one consistent file, so a live WAL needs no copying.
        self.with_conn(|conn| {
            conn.execute("VACUUM INTO ?1", [destination.to_string_lossy().as_ref()])
                .map_err(db_error("Could not write the database snapshot"))?;
            Ok(())
        })
    }

    /// Swaps the live library for a backup file without closing the connection.
    /// SQLite's backup API copies into the destination inside one transaction, so
    /// a failure halfway leaves the current library byte-identical; the caller is
    /// still expected to snapshot first, because a successful restore is just as
    /// destructive when the wrong file was picked.
    pub fn restore_from(&self, source: &Path) -> AppResult<()> {
        let from = backup::open_read_only(source)?;
        let mut to = self.lock()?;
        let copy = rusqlite::backup::Backup::new(&from, &mut to)
            .map_err(db_error("Could not start restoring the backup"))?;
        copy.run_to_completion(256, std::time::Duration::from_millis(0), None)
            .map_err(db_error("Could not restore the library from that backup"))
    }

    fn lock(&self) -> AppResult<MutexGuard<'_, Connection>> {
        self.conn.lock().map_err(|_| {
            AppError::database("Database connection is in a bad state — restart the app")
        })
    }
}

pub(crate) fn db_error(user_message: &'static str) -> impl FnOnce(rusqlite::Error) -> AppError {
    move |source| AppError::database(user_message).with_source(source)
}

fn configure(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "PRAGMA foreign_keys = ON;
         PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA busy_timeout = 5000;
         -- A library is a few hundred MB of bodies; the 2 MB default cache would
         -- turn every body read into a page-cache miss of its own.
         PRAGMA cache_size = -20000;
         -- File-backed mapping for body reads: no copy through the page cache, and
         -- 128 MB is small enough that iOS never sees a reservation it dislikes.
         PRAGMA mmap_size = 134217728;
         -- The WAL is a scratch file, not storage: cap it instead of letting a
         -- long-lived reader keep every checkpointed frame around.
         PRAGMA journal_size_limit = 33554432;",
    )
    .map_err(db_error("Could not configure the database connection"))
}

/// A migration that rewrites rows (`002` compressed every body) hands the pages it
/// replaced to the freelist instead of the disk, so the file can end up **larger**
/// than before even though every row got smaller. Hand them back here, at the end of
/// migrate, rather than waiting for the storage cap to evict something.
const RECLAIM_THRESHOLD_BYTES: i64 = 8 * 1024 * 1024;

fn reclaim_freed_pages(conn: &Connection) -> AppResult<()> {
    if repo::storage::usage(conn)?.free_bytes < RECLAIM_THRESHOLD_BYTES {
        return Ok(());
    }
    repo::storage::vacuum(conn)?;
    repo::storage::checkpoint(conn)
}

fn current_version(conn: &Connection) -> AppResult<u32> {
    let has_table = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master
                           WHERE type = 'table' AND name = 'schema_migrations')",
            [],
            |row| row.get::<_, bool>(0),
        )
        .map_err(db_error("Could not read the table list"))?;
    if !has_table {
        return Ok(0);
    }

    let version = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get::<_, i64>(0),
        )
        .map_err(db_error("Could not read the schema version"))?;
    u32::try_from(version).map_err(|source| {
        AppError::database("Schema version is newer than this build supports").with_source(source)
    })
}

fn scalar(conn: &Connection, sql: &'static str, user_message: &'static str) -> AppResult<i32> {
    conn.query_row(sql, [], |row| row.get(0))
        .map_err(db_error(user_message))
}
