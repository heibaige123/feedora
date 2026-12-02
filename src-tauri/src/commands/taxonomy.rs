use feedora_core::types::{CategorySummary, TagRef, TagSummary};
use feedora_shared::AppResult;
use tauri::State;

use crate::commands::ensure_id;
use crate::state::AppState;

#[tauri::command]
#[specta::specta]
pub async fn groups_list(state: State<'_, AppState>) -> AppResult<Vec<CategorySummary>> {
    state.core.list_categories()
}

#[tauri::command]
#[specta::specta]
pub async fn groups_create(state: State<'_, AppState>, name: String) -> AppResult<CategorySummary> {
    state.core.create_category(&name)
}

#[tauri::command]
#[specta::specta]
pub async fn groups_rename(
    state: State<'_, AppState>,
    group_id: String,
    name: String,
) -> AppResult<()> {
    ensure_id(&group_id, "group id")?;
    state.core.rename_category(&group_id, &name)
}

#[tauri::command]
#[specta::specta]
pub async fn groups_remove(state: State<'_, AppState>, group_id: String) -> AppResult<()> {
    ensure_id(&group_id, "group id")?;
    state.core.delete_category(&group_id)
}

#[tauri::command]
#[specta::specta]
pub async fn feeds_set_group(
    state: State<'_, AppState>,
    feed_id: String,
    group_id: Option<String>,
) -> AppResult<()> {
    ensure_id(&feed_id, "feed id")?;
    if let Some(group_id) = group_id.as_deref() {
        ensure_id(group_id, "group id")?;
    }
    state.core.set_feed_category(&feed_id, group_id.as_deref())
}

#[tauri::command]
#[specta::specta]
pub async fn groups_reorder(state: State<'_, AppState>, group_ids: Vec<String>) -> AppResult<()> {
    for group_id in &group_ids {
        ensure_id(group_id, "group id")?;
    }
    state.core.reorder_categories(&group_ids)
}

#[tauri::command]
#[specta::specta]
pub async fn feeds_reorder(state: State<'_, AppState>, feed_ids: Vec<String>) -> AppResult<()> {
    for feed_id in &feed_ids {
        ensure_id(feed_id, "feed id")?;
    }
    state.core.reorder_feeds(&feed_ids)
}

#[tauri::command]
#[specta::specta]
pub async fn tags_list(state: State<'_, AppState>) -> AppResult<Vec<TagSummary>> {
    state.core.list_tags()
}

#[tauri::command]
#[specta::specta]
pub async fn feeds_set_tags(
    state: State<'_, AppState>,
    feed_id: String,
    tags: Vec<String>,
) -> AppResult<Vec<TagRef>> {
    ensure_id(&feed_id, "feed id")?;
    state.core.set_feed_tags(&feed_id, &tags)
}

#[tauri::command]
#[specta::specta]
pub async fn tags_rename(
    state: State<'_, AppState>,
    tag_id: String,
    name: String,
) -> AppResult<()> {
    ensure_id(&tag_id, "tag id")?;
    state.core.rename_tag(&tag_id, &name)
}

#[tauri::command]
#[specta::specta]
pub async fn tags_remove(state: State<'_, AppState>, tag_id: String) -> AppResult<()> {
    ensure_id(&tag_id, "tag id")?;
    state.core.delete_tag(&tag_id)
}
