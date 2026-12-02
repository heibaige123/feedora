use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use feedora_core::types::{AddResult, DiscoverResult, FeedSummary, RefreshResult, TagRef};
use feedora_shared::validate_id;
use serde::Deserialize;
use serde_json::json;

use crate::ApiState;
use crate::error::ApiError;
use crate::extract::ApiJson;

pub fn routes() -> Router<ApiState> {
    Router::new()
        .route("/api/feeds", get(list).post(add))
        .route("/api/feeds/discover", post(discover))
        .route("/api/feeds/refresh", post(refresh_all))
        .route("/api/feeds/reorder", post(reorder))
        .route("/api/feeds/{id}", delete(remove))
        .route("/api/feeds/{id}/refresh", post(refresh))
        .route("/api/feeds/{id}/icon", get(icon))
        .route("/api/feeds/{id}/group", post(set_group))
        .route("/api/feeds/{id}/tags", post(set_tags))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AddFeedBody {
    pub url: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SetGroupBody {
    pub group_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SetTagsBody {
    pub names: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReorderBody {
    pub ids: Vec<String>,
}

async fn list(State(state): State<ApiState>) -> Result<Json<Vec<FeedSummary>>, ApiError> {
    Ok(Json(state.core.list_feeds()?))
}

async fn discover(
    State(state): State<ApiState>,
    ApiJson(body): ApiJson<AddFeedBody>,
) -> Result<Json<DiscoverResult>, ApiError> {
    let url = feedora_core::validate_input(&body.url)?;
    Ok(Json(state.core.discover(url).await?))
}

async fn add(
    State(state): State<ApiState>,
    ApiJson(body): ApiJson<AddFeedBody>,
) -> Result<(StatusCode, Json<AddResult>), ApiError> {
    let url = feedora_core::validate_input(&body.url)?;
    let result = state.core.add(url).await?;
    let status = if result.already_existed {
        StatusCode::OK
    } else {
        StatusCode::CREATED
    };
    Ok((status, Json(result)))
}

async fn remove(
    State(state): State<ApiState>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    validate_id(&id, "feed id")?;
    state.core.remove_feed(&id)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn refresh(
    State(state): State<ApiState>,
    Path(id): Path<String>,
) -> Result<Json<RefreshResult>, ApiError> {
    validate_id(&id, "feed id")?;
    Ok(Json(state.core.refresh(&id).await?))
}

async fn refresh_all(State(state): State<ApiState>) -> Result<Json<Vec<RefreshResult>>, ApiError> {
    Ok(Json(state.core.refresh_all().await?))
}

async fn icon(
    State(state): State<ApiState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, ApiError> {
    validate_id(&id, "feed id")?;
    Ok(Json(json!({ "dataUrl": state.core.feed_icon(&id).await? })))
}

async fn set_group(
    State(state): State<ApiState>,
    Path(id): Path<String>,
    ApiJson(body): ApiJson<SetGroupBody>,
) -> Result<StatusCode, ApiError> {
    validate_id(&id, "feed id")?;
    if let Some(group_id) = body.group_id.as_deref() {
        validate_id(group_id, "group id")?;
    }
    state
        .core
        .set_feed_category(&id, body.group_id.as_deref())?;
    Ok(StatusCode::NO_CONTENT)
}

async fn set_tags(
    State(state): State<ApiState>,
    Path(id): Path<String>,
    ApiJson(body): ApiJson<SetTagsBody>,
) -> Result<Json<Vec<TagRef>>, ApiError> {
    validate_id(&id, "feed id")?;
    Ok(Json(state.core.set_feed_tags(&id, &body.names)?))
}

async fn reorder(
    State(state): State<ApiState>,
    ApiJson(body): ApiJson<ReorderBody>,
) -> Result<StatusCode, ApiError> {
    for id in &body.ids {
        validate_id(id, "feed id")?;
    }
    state.core.reorder_feeds(&body.ids)?;
    Ok(StatusCode::NO_CONTENT)
}
