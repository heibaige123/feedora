//! Reading a backup back in. The file is the library's own SQLite image
//! (`VACUUM INTO`), so validation is structural — a real SQLite file, our
//! tables, a schema this build knows — and the swap itself uses SQLite's backup
//! API, which keeps the open connection alive instead of replacing a file out
//! from under it.

use std::path::Path;

use feedora_shared::{AppError, AppResult};
use rusqlite::{Connection, OpenFlags};

/// A file without these tables is some other database, not this app's library.
const REQUIRED_TABLES: [&str; 3] = ["feeds", "articles", "article_contents"];

const NOT_A_BACKUP: &str = "That file is not a Feedora backup";
const DAMAGED: &str = "That backup is damaged and cannot be restored";

#[derive(Debug, Clone, Copy)]
pub struct BackupInfo {
    pub schema_version: u32,
    pub feed_count: i32,
    pub article_count: i32,
}

/// Cheap enough to run for every row of the settings list: no page scan beyond
/// the two counts. [`verify_integrity`] is the expensive half and only runs on
/// the file the user actually picked.
pub fn inspect(path: &Path) -> AppResult<BackupInfo> {
    let conn = open_read_only(path)?;
    for table in REQUIRED_TABLES {
        if !has_table(&conn, table)? {
            return Err(AppError::invalid_input(NOT_A_BACKUP));
        }
    }
    Ok(BackupInfo {
        schema_version: schema_version(&conn)?,
        feed_count: count(&conn, "feeds")?,
        article_count: count(&conn, "articles")?,
    })
}

/// Reads every page, so a truncated or half-copied file is refused before the
/// live library is touched.
pub fn verify_integrity(path: &Path) -> AppResult<()> {
    let conn = open_read_only(path)?;
    let verdict: String = conn
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .map_err(|source| AppError::invalid_input(DAMAGED).with_source(source))?;
    if verdict == "ok" {
        Ok(())
    } else {
        Err(AppError::invalid_input(DAMAGED))
    }
}

/// Read-only on purpose: the file is user data we may only look at, and a
/// writable open would also create a `-journal` beside someone's backup.
pub fn open_read_only(path: &Path) -> AppResult<Connection> {
    Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|source| AppError::invalid_input(NOT_A_BACKUP).with_source(source))
}

fn has_table(conn: &Connection, table: &str) -> AppResult<bool> {
    let sql = "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1)";
    conn.query_row(sql, [table], |row| row.get(0))
        .map_err(|source| AppError::invalid_input(NOT_A_BACKUP).with_source(source))
}

// The version lives in the migrations table, not `PRAGMA user_version`: the
// migrator owns one record and the file header would be a second truth.
fn schema_version(conn: &Connection) -> AppResult<u32> {
    if !has_table(conn, "schema_migrations")? {
        return Ok(0);
    }
    let version: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get(0),
        )
        .map_err(|source| AppError::invalid_input(NOT_A_BACKUP).with_source(source))?;
    Ok(u32::try_from(version).unwrap_or(0))
}

// The table name is a constant from this file, never user input, so it cannot
// carry injection; `count(*)` is the only shape these two queries take.
fn count(conn: &Connection, table: &str) -> AppResult<i32> {
    let sql = format!("SELECT count(*) FROM {table}");
    conn.query_row(&sql, [], |row| row.get(0))
        .map_err(|source| AppError::invalid_input(NOT_A_BACKUP).with_source(source))
}
