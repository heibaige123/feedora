use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::routing::{get, patch, post};
use axum::{Json, Router};
use feedora_core::types::{CategorySummary, TagSummary};
use feedora_shared::validate_id;
use serde::Deserialize;

use crate::ApiState;
use crate::error::ApiError;
use crate::extract::ApiJson;

pub fn routes() -> Router<ApiState> {
    Router::new()
        .route("/api/groups", get(list_groups).post(create_group))
        .route("/api/groups/reorder", post(reorder_groups))
        .route("/api/groups/{id}", patch(rename_group).delete(delete_group))
        .route("/api/tags", get(list_tags))
        .route("/api/tags/{id}", patch(rename_tag).delete(delete_tag))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NameBody {
    pub name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReorderBody {
    pub ids: Vec<String>,
}

async fn list_groups(
    State(state): State<ApiState>,
) -> Result<Json<Vec<CategorySummary>>, ApiError> {
    Ok(Json(state.core.list_categories()?))
}

async fn create_group(
    State(state): State<ApiState>,
    ApiJson(body): ApiJson<NameBody>,
) -> Result<(StatusCode, Json<CategorySummary>), ApiError> {
    let group = state.core.create_category(&body.name)?;
    Ok((StatusCode::CREATED, Json(group)))
}

async fn rename_group(
    State(state): State<ApiState>,
    Path(id): Path<String>,
    ApiJson(body): ApiJson<NameBody>,
) -> Result<StatusCode, ApiError> {
    validate_id(&id, "group id")?;
    state.core.rename_category(&id, &body.name)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn delete_group(
    State(state): State<ApiState>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    validate_id(&id, "group id")?;
    state.core.delete_category(&id)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn reorder_groups(
    State(state): State<ApiState>,
    ApiJson(body): ApiJson<ReorderBody>,
) -> Result<StatusCode, ApiError> {
    for id in &body.ids {
        validate_id(id, "group id")?;
    }
    state.core.reorder_categories(&body.ids)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn list_tags(State(state): State<ApiState>) -> Result<Json<Vec<TagSummary>>, ApiError> {
    Ok(Json(state.core.list_tags()?))
}

async fn rename_tag(
    State(state): State<ApiState>,
    Path(id): Path<String>,
    ApiJson(body): ApiJson<NameBody>,
) -> Result<StatusCode, ApiError> {
    validate_id(&id, "tag id")?;
    state.core.rename_tag(&id, &body.name)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn delete_tag(
    State(state): State<ApiState>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    validate_id(&id, "tag id")?;
    state.core.delete_tag(&id)?;
    Ok(StatusCode::NO_CONTENT)
}
