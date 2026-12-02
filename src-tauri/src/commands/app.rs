use feedora_core::{PurgeOutcome, StorageUsage};
use feedora_shared::AppResult;
use serde::Serialize;
use tauri::State;

use crate::state::AppState;

#[derive(Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub tauri_version: String,
    pub os: String,
    pub arch: String,
    pub db_path: String,
    pub schema_version: u32,
}

#[tauri::command]
#[specta::specta]
pub fn app_info(app: tauri::AppHandle, state: State<'_, AppState>) -> AppResult<AppInfo> {
    let package = app.package_info();

    Ok(AppInfo {
        name: package.name.clone(),
        version: package.version.to_string(),
        tauri_version: tauri::VERSION.to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        db_path: state.db_path.display().to_string(),
        schema_version: state.db.schema_version()?,
    })
}

#[tauri::command]
#[specta::specta]
pub async fn storage_usage(state: State<'_, AppState>) -> AppResult<StorageUsage> {
    state.core.storage_usage()
}

#[tauri::command]
#[specta::specta]
pub async fn storage_set_limit(
    state: State<'_, AppState>,
    limit_bytes: Option<f64>,
) -> AppResult<StorageUsage> {
    // The range matches the presets the panel offers, and the core checks it too:
    // an agent or a stray IPC call must not be able to set a 1 KB cap.
    state
        .core
        .set_storage_limit(limit_bytes.map(|bytes| bytes.round() as i64))
}

#[tauri::command]
#[specta::specta]
pub async fn storage_purge(state: State<'_, AppState>) -> AppResult<PurgeOutcome> {
    state.core.purge_unstarred_articles()
}
