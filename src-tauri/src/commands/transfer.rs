use feedora_core::types::ImportSummary;
use feedora_shared::{AppError, AppResult};
use tauri::State;

use crate::state::AppState;

const MAX_OPML_BYTES: usize = 10 * 1024 * 1024;

/// `path` comes from the platform save dialog, so the reader chose where the file
/// lands; core refuses anything that is not absolute.
#[tauri::command]
#[specta::specta]
pub async fn opml_export(state: State<'_, AppState>, path: String) -> AppResult<()> {
    state.core.export_opml_to(&path)
}

#[tauri::command]
#[specta::specta]
pub async fn opml_import(state: State<'_, AppState>, xml: String) -> AppResult<ImportSummary> {
    if xml.len() > MAX_OPML_BYTES {
        return Err(AppError::invalid_input("OPML file is too large"));
    }
    state.core.import_opml(&xml)
}
