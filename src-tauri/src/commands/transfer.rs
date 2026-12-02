use std::path::PathBuf;

use feedora_core::types::ImportSummary;
use feedora_shared::{AppError, AppResult};
use tauri::State;

use crate::state::AppState;

const MAX_OPML_BYTES: usize = 10 * 1024 * 1024;

#[tauri::command]
#[specta::specta]
pub fn opml_export(state: State<'_, AppState>) -> AppResult<String> {
    let xml = state.core.export_opml()?;
    let path = backups_dir(&state)?.join(format!("feedora-opml-{}.opml", timestamp_slug()));
    std::fs::write(&path, xml)
        .map_err(|source| AppError::io("Could not write the OPML file").with_source(source))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
#[specta::specta]
pub fn opml_import(state: State<'_, AppState>, xml: String) -> AppResult<ImportSummary> {
    if xml.len() > MAX_OPML_BYTES {
        return Err(AppError::invalid_input("OPML file is too large"));
    }
    state.core.import_opml(&xml)
}

#[tauri::command]
#[specta::specta]
pub fn backup_create(state: State<'_, AppState>) -> AppResult<String> {
    let destination: PathBuf =
        backups_dir(&state)?.join(format!("feedora-{}.db", timestamp_slug()));
    let target = destination
        .to_str()
        .ok_or_else(|| AppError::io("Backup path is not valid UTF-8"))?
        .to_string();

    state.db.with_conn(|conn| {
        conn.execute("VACUUM INTO ?1", [&target])
            .map_err(|source| AppError::database("Backup failed").with_source(source))?;
        Ok(())
    })?;

    Ok(target)
}

fn backups_dir(state: &AppState) -> AppResult<PathBuf> {
    let dir = state
        .db_path
        .parent()
        .map(|parent| parent.join("backups"))
        .ok_or_else(|| AppError::io("Could not locate the backup directory"))?;
    std::fs::create_dir_all(&dir).map_err(|source| {
        AppError::io("Could not create the backup directory").with_source(source)
    })?;
    Ok(dir)
}

fn timestamp_slug() -> String {
    let now = feedora_shared::now_utc_iso();
    let digits: String = now.chars().filter(|ch| ch.is_ascii_digit()).collect();
    match (digits.get(0..8), digits.get(8..14)) {
        (Some(date), Some(clock)) => format!("{date}-{clock}"),
        _ => "backup".to_string(),
    }
}
