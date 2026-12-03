use feedora_core::types::ImportSummary;
use feedora_core::{BackupEntry, RestoreOutcome};
use feedora_shared::{AppError, AppResult};
use tauri::State;

use crate::state::AppState;

const MAX_OPML_BYTES: usize = 10 * 1024 * 1024;

#[tauri::command]
#[specta::specta]
pub async fn opml_export(state: State<'_, AppState>) -> AppResult<String> {
    state.core.export_opml_file()
}

#[tauri::command]
#[specta::specta]
pub async fn opml_import(state: State<'_, AppState>, xml: String) -> AppResult<ImportSummary> {
    if xml.len() > MAX_OPML_BYTES {
        return Err(AppError::invalid_input("OPML file is too large"));
    }
    state.core.import_opml(&xml)
}

/// Freezes the library into the backups folder. Restoring it is
/// `backup_restore`; the naming and the folder belong to core, so the two
/// commands cannot drift apart.
#[tauri::command]
#[specta::specta]
pub async fn backup_create(state: State<'_, AppState>) -> AppResult<String> {
    state.core.create_backup()
}

#[tauri::command]
#[specta::specta]
pub async fn backup_list(state: State<'_, AppState>) -> AppResult<Vec<BackupEntry>> {
    state.core.list_backups()
}

/// Replaces the whole library with a file from the backups folder. The current
/// library is snapshotted first, so a wrong pick is undone by restoring that
/// snapshot.
#[tauri::command]
#[specta::specta]
pub async fn backup_restore(state: State<'_, AppState>, path: String) -> AppResult<RestoreOutcome> {
    state.core.restore_backup(&path)
}
