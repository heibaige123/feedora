//! Backup bookkeeping: where snapshots live, which of them can be restored, and
//! the order of operations that makes a restore reversible.

use std::fs;
use std::path::{Path, PathBuf};

use feedora_db::{LATEST_VERSION, backup as db_backup};
use feedora_shared::{AppError, AppResult, iso_from_unix_millis, now_utc_iso};
use serde::Serialize;

use crate::Core;

const BACKUP_PREFIX: &str = "feedora";
const SAFETY_PREFIX: &str = "feedora-pre-restore";
const OPML_PREFIX: &str = "feedora-opml";

/// How many hand-made snapshots stay on disk. A snapshot is the whole library, so an
/// uncapped folder quietly grows to gigabytes — and the storage cap does not see it,
/// because that cap measures SQLite pages, not this directory.
///
/// Only `feedora-<stamp>.db` is pruned: a safety copy is the undo for a restore the
/// reader just made, so it is never deleted behind their back.
const MAX_BACKUPS: usize = 5;

/// One row of the settings list. A file that cannot be restored still shows up —
/// silently vanishing from the list would read as "the backup was never made".
#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct BackupEntry {
    pub name: String,
    pub path: String,
    /// `f64` because specta refuses to export 64-bit integers; a byte count stays
    /// exact far beyond any library this app can hold.
    pub bytes: f64,
    pub schema_version: u32,
    pub feeds: i32,
    pub articles: i32,
    /// When the file was written, so the list can say "12-03 21:11" instead of a
    /// 28-character file name.
    pub created_at: Option<String>,
    /// Why this file is not restorable; `None` when it is.
    pub problem: Option<BackupProblem>,
}

/// A machine code, not a sentence: the settings list has 11px of width for it and
/// the copy belongs to the UI (English `AppError` text is for failures, not rows).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum BackupProblem {
    /// Written by a build whose schema is newer than this one.
    Newer,
    /// A Feedora database, but with no schema record at all.
    Unversioned,
    /// Not a library, or SQLite says the pages are damaged.
    Unreadable,
}

#[derive(Debug, Clone, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct RestoreOutcome {
    pub name: String,
    pub feeds: i32,
    pub articles: i32,
    /// The schema the library ended up on, after a backup older than this build
    /// was migrated forward.
    pub schema_version: u32,
    /// Snapshot of the library this restore replaced, so a wrong pick can be
    /// undone by restoring it the same way.
    pub safety_copy: String,
}

impl Core {
    /// The directory `backup_create` writes into and `backup_list` reads. Set once
    /// at startup beside the database file, so the two never disagree.
    pub fn with_backup_dir(mut self, dir: impl Into<PathBuf>) -> Self {
        self.backup_dir = Some(dir.into());
        self
    }

    pub fn create_backup(&self) -> AppResult<String> {
        let dir = self.backup_dir()?.to_path_buf();
        let path = self.snapshot(&dir, BACKUP_PREFIX)?;
        prune_regular_backups(&dir);
        Ok(path.to_string_lossy().into_owned())
    }

    /// Removes one snapshot from the backups folder. Same rule as restoring: only a
    /// file this app wrote there, so the renderer never names an arbitrary path.
    pub fn delete_backup(&self, requested: &str) -> AppResult<()> {
        let dir = self.backup_dir()?.to_path_buf();
        let path = resolve_backup(&dir, requested)?;
        fs::remove_file(&path)
            .map_err(|source| AppError::io("Could not delete the backup file").with_source(source))
    }

    /// Writes the OPML export beside the backups: both are "files the user may take
    /// away", so they live in one folder instead of a second location to remember.
    pub fn export_opml_file(&self) -> AppResult<String> {
        let dir = self.backup_dir()?.to_path_buf();
        let xml = self.export_opml()?;
        create_dir(&dir)?;
        let path = unique_path(&dir, OPML_PREFIX, "opml");
        fs::write(&path, xml)
            .map_err(|source| AppError::io("Could not write the OPML file").with_source(source))?;
        Ok(path.to_string_lossy().into_owned())
    }

    /// Newest first: the file name carries the timestamp the snapshot was taken.
    /// A missing directory is an empty list, not an error — the first backup is
    /// what creates it.
    pub fn list_backups(&self) -> AppResult<Vec<BackupEntry>> {
        let dir = self.backup_dir()?;
        if !dir.is_dir() {
            return Ok(Vec::new());
        }
        let entries = fs::read_dir(dir).map_err(|source| {
            AppError::io("Could not read the backup directory").with_source(source)
        })?;
        let mut list = Vec::new();
        for entry in entries {
            let entry = entry.map_err(|source| {
                AppError::io("Could not read the backup directory").with_source(source)
            })?;
            let path = entry.path();
            let is_file = entry
                .file_type()
                .map(|kind| kind.is_file())
                .unwrap_or(false);
            if is_file && path.extension().and_then(|ext| ext.to_str()) == Some("db") {
                list.push(describe_backup(&path));
            }
        }
        list.sort_by(|left, right| right.name.cmp(&left.name));
        Ok(list)
    }

    /// Replaces the whole library with a backup. Order matters: the file is
    /// verified on its own, then the current library is snapshotted, and only then
    /// is anything overwritten.
    pub fn restore_backup(&self, requested: &str) -> AppResult<RestoreOutcome> {
        let dir = self.backup_dir()?.to_path_buf();
        let path = resolve_backup(&dir, requested)?;
        let info = db_backup::inspect(&path)?;
        if let Some(problem) = schema_problem(info.schema_version) {
            return Err(AppError::invalid_input(problem_sentence(
                problem,
                info.schema_version,
            )));
        }
        db_backup::verify_integrity(&path)?;

        let safety = self.snapshot(&dir, SAFETY_PREFIX)?;
        self.db.restore_from(&path)?;
        // A backup from an older build is still a valid library: the migrator
        // brings it forward exactly as it would at the next launch.
        let schema_version = self.db.migrate()?;
        self.notify_changes();

        Ok(RestoreOutcome {
            name: file_name(&path),
            feeds: info.feed_count,
            articles: info.article_count,
            schema_version,
            safety_copy: safety.to_string_lossy().into_owned(),
        })
    }

    fn backup_dir(&self) -> AppResult<&Path> {
        self.backup_dir
            .as_deref()
            .ok_or_else(|| AppError::io("Could not locate the backup directory"))
    }

    fn snapshot(&self, dir: &Path, prefix: &str) -> AppResult<PathBuf> {
        create_dir(dir)?;
        let path = unique_path(dir, prefix, "db");
        self.db.snapshot(&path)?;
        Ok(path)
    }
}

fn describe_backup(path: &Path) -> BackupEntry {
    let metadata = fs::metadata(path).ok();
    let mut entry = BackupEntry {
        name: file_name(path),
        path: path.to_string_lossy().into_owned(),
        bytes: metadata.as_ref().map_or(0.0, |meta| meta.len() as f64),
        schema_version: 0,
        feeds: 0,
        articles: 0,
        created_at: metadata
            .and_then(|meta| meta.modified().ok())
            .and_then(written_at),
        problem: Some(BackupProblem::Unreadable),
    };
    if let Ok(info) = db_backup::inspect(path) {
        entry.schema_version = info.schema_version;
        entry.feeds = info.feed_count;
        entry.articles = info.article_count;
        entry.problem = schema_problem(info.schema_version);
    }
    entry
}

/// `None` = this build can restore it.
fn schema_problem(version: u32) -> Option<BackupProblem> {
    if version > LATEST_VERSION {
        return Some(BackupProblem::Newer);
    }
    if version == 0 {
        return Some(BackupProblem::Unversioned);
    }
    None
}

/// The English failure text for the command path; the list itself shows the code.
fn problem_sentence(problem: BackupProblem, version: u32) -> String {
    match problem {
        BackupProblem::Newer => format!(
            "That backup was made by a newer Feedora (schema v{version}, this build reads v{LATEST_VERSION})"
        ),
        BackupProblem::Unversioned => "That file has no Feedora schema".to_string(),
        BackupProblem::Unreadable => "That file is not a Feedora backup".to_string(),
    }
}

fn written_at(modified: std::time::SystemTime) -> Option<String> {
    let millis = modified
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?
        .as_millis();
    iso_from_unix_millis(i64::try_from(millis).ok()?)
}

/// Restores are limited to the folder this app writes into: the renderer never
/// gets to name an arbitrary path for Rust to read.
fn resolve_backup(dir: &Path, requested: &str) -> AppResult<PathBuf> {
    let path = fs::canonicalize(requested).map_err(|source| {
        AppError::not_found("That backup file is no longer there").with_source(source)
    })?;
    let root = fs::canonicalize(dir).map_err(|source| {
        AppError::io("Could not locate the backup directory").with_source(source)
    })?;
    let is_ours = path.parent() == Some(root.as_path())
        && path.extension().and_then(|ext| ext.to_str()) == Some("db");
    if !is_ours {
        return Err(AppError::invalid_input(
            "Only a backup in the Feedora backups folder can be restored",
        ));
    }
    Ok(path)
}

fn create_dir(dir: &Path) -> AppResult<()> {
    fs::create_dir_all(dir)
        .map_err(|source| AppError::io("Could not create the backup directory").with_source(source))
}

/// `VACUUM INTO` refuses to overwrite, so two snapshots in the same millisecond
/// get a numeric suffix instead of failing the second one.
fn unique_path(dir: &Path, prefix: &str, extension: &str) -> PathBuf {
    let stamp = timestamp_slug();
    let mut candidate = dir.join(format!("{prefix}-{stamp}.{extension}"));
    let mut suffix = 1;
    while candidate.exists() {
        candidate = dir.join(format!("{prefix}-{stamp}-{suffix}.{extension}"));
        suffix += 1;
    }
    candidate
}

/// `20261203-211119123`: sortable, no characters a file system minds, and precise
/// enough that two backups in the same second still differ.
fn timestamp_slug() -> String {
    let now = now_utc_iso();
    let digits: String = now.chars().filter(char::is_ascii_digit).collect();
    match (digits.get(0..8), digits.get(8..17)) {
        (Some(date), Some(clock)) => format!("{date}-{clock}"),
        _ => "backup".to_string(),
    }
}

fn file_name(path: &Path) -> String {
    path.file_name()
        .and_then(|name| name.to_str())
        .unwrap_or_default()
        .to_string()
}

/// True for a snapshot this app took on request. The safety copies and the OPML
/// exports sit in the same folder and are excluded on purpose.
fn is_regular_backup(name: &str) -> bool {
    name.starts_with(BACKUP_PREFIX)
        && !name.starts_with(SAFETY_PREFIX)
        && !name.starts_with(OPML_PREFIX)
        && name.ends_with(".db")
}

/// Keeps the newest [`MAX_BACKUPS`] snapshots and deletes the rest. Names carry a
/// fixed timestamp, so sorting them as text sorts them by time.
fn prune_regular_backups(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut names: Vec<String> = entries
        .filter_map(|entry| entry.ok()?.file_name().into_string().ok())
        .filter(|name| is_regular_backup(name))
        .collect();
    if names.len() <= MAX_BACKUPS {
        return;
    }
    names.sort();
    let excess = names.len() - MAX_BACKUPS;
    for name in names.into_iter().take(excess) {
        if let Err(error) = fs::remove_file(dir.join(&name)) {
            tracing::warn!(%name, %error, "could not prune an old backup");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|elapsed| elapsed.as_nanos())
            .unwrap_or_default();
        std::env::temp_dir().join(format!(
            "feedora-backup-unit-{name}-{}-{stamp}",
            std::process::id()
        ))
    }

    #[test]
    fn a_newer_or_missing_schema_is_a_problem_and_a_current_one_is_not() {
        assert_eq!(schema_problem(0), Some(BackupProblem::Unversioned));
        assert_eq!(schema_problem(LATEST_VERSION), None);
        assert_eq!(
            schema_problem(LATEST_VERSION + 1),
            Some(BackupProblem::Newer)
        );
    }

    #[test]
    fn the_stamp_is_sortable_and_file_safe() {
        let stamp = timestamp_slug();
        assert_eq!(stamp.len(), 18, "date-clock, got {stamp}");
        assert!(
            stamp.chars().all(|ch| ch.is_ascii_digit() || ch == '-'),
            "{stamp}"
        );
    }

    #[test]
    fn only_snapshots_the_user_asked_for_are_pruned() {
        assert!(is_regular_backup("feedora-20261203-211119123.db"));
        assert!(
            !is_regular_backup("feedora-pre-restore-20261203-211119123.db"),
            "the undo copy of a restore is never deleted automatically"
        );
        assert!(!is_regular_backup("feedora-opml-20261203-211119123.opml"));
        assert!(!is_regular_backup("notes.db"));
    }

    #[test]
    fn pruning_keeps_the_newest_snapshots() {
        let dir = temp_dir("prune");
        fs::create_dir_all(&dir).expect("temp dir");
        let names: Vec<String> = (1..=MAX_BACKUPS + 2)
            .map(|index| format!("feedora-202612{:02}-000000000.db", index))
            .collect();
        let safety = "feedora-pre-restore-20261201-000000000.db".to_string();
        for name in names.iter().chain(std::iter::once(&safety)) {
            fs::write(dir.join(name), b"x").expect("write fixture");
        }

        prune_regular_backups(&dir);

        let kept: Vec<String> = names
            .into_iter()
            .filter(|name| dir.join(name).exists())
            .collect();
        assert_eq!(kept.len(), MAX_BACKUPS, "kept: {kept:?}");
        assert!(
            !kept.contains(&"feedora-20261201-000000000.db".to_string()),
            "the oldest snapshot goes first"
        );
        assert!(
            dir.join(&safety).exists(),
            "the safety copy of a restore is never pruned"
        );
        fs::remove_dir_all(&dir).expect("clean temp dir");
    }
}
