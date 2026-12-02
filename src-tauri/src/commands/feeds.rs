use feedora_core::types::{AddResult, DiscoverResult, FeedSummary, RefreshResult};
use feedora_shared::AppResult;
use tauri::State;

use crate::commands::ensure_id;
use crate::state::AppState;

#[tauri::command]
#[specta::specta]
pub async fn feeds_list(state: State<'_, AppState>) -> AppResult<Vec<FeedSummary>> {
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
pub async fn feeds_remove(state: State<'_, AppState>, feed_id: String) -> AppResult<()> {
    ensure_id(&feed_id, "feed id")?;
    state.core.remove_feed(&feed_id)
}

#[tauri::command]
#[specta::specta]
pub async fn feeds_icon(state: State<'_, AppState>, feed_id: String) -> AppResult<Option<String>> {
    ensure_id(&feed_id, "feed id")?;
    state.core.feed_icon(&feed_id).await
}

pub fn validate_url(input: &str) -> AppResult<String> {
    Ok(feedora_core::validate_input(input)?.to_string())
}
