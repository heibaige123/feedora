use feedora_core::types::{AddResult, DiscoverResult, FeedSummary, RefreshResult};
use feedora_shared::{AppError, AppResult};
use tauri::State;

use crate::commands::ensure_id;
use crate::state::AppState;

const MAX_URL_LEN: usize = 2048;

#[tauri::command]
#[specta::specta]
pub fn feeds_list(state: State<'_, AppState>) -> AppResult<Vec<FeedSummary>> {
    state.core.list_feeds()
}

#[tauri::command]
#[specta::specta]
pub async fn feeds_discover(state: State<'_, AppState>, url: String) -> AppResult<DiscoverResult> {
    let url = validate_url(&url)?;
    state.core.discover(&url).await
}

#[tauri::command]
#[specta::specta]
pub async fn feeds_add(state: State<'_, AppState>, url: String) -> AppResult<AddResult> {
    let url = validate_url(&url)?;
    state.core.add(&url).await
}

#[tauri::command]
#[specta::specta]
pub async fn feeds_refresh(
    state: State<'_, AppState>,
    feed_id: String,
) -> AppResult<RefreshResult> {
    ensure_id(&feed_id, "feed id")?;
    state.core.refresh(&feed_id).await
}

#[tauri::command]
#[specta::specta]
pub async fn feeds_refresh_all(state: State<'_, AppState>) -> AppResult<Vec<RefreshResult>> {
    state.core.refresh_all().await
}

#[tauri::command]
#[specta::specta]
pub fn feeds_remove(state: State<'_, AppState>, feed_id: String) -> AppResult<()> {
    ensure_id(&feed_id, "feed id")?;
    state.core.remove_feed(&feed_id)
}

#[tauri::command]
#[specta::specta]
pub async fn feeds_icon(state: State<'_, AppState>, feed_id: String) -> AppResult<Option<String>> {
    ensure_id(&feed_id, "feed id")?;
    state.core.feed_icon(&feed_id).await
}

#[tauri::command]
#[specta::specta]
pub fn feeds_set_paused(
    state: State<'_, AppState>,
    feed_id: String,
    paused: bool,
) -> AppResult<()> {
    ensure_id(&feed_id, "feed id")?;
    state.core.set_paused(&feed_id, paused)
}

pub fn validate_url(input: &str) -> AppResult<String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err(AppError::invalid_input("Enter a feed URL"));
    }
    if trimmed.chars().count() > MAX_URL_LEN {
        return Err(AppError::invalid_input(
            "Address is too long — check for pasted junk",
        ));
    }
    Ok(trimmed.to_string())
}
