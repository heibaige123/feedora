use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::routing::{get, post};
use axum::{Json, Router};
use feedora_core::types::{ArticleListResult, ArticleQuery, ArticleView};
use feedora_db::repo::ArticleDetail;
use feedora_shared::validate_id;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::ApiState;
use crate::error::ApiError;
use crate::extract::{ApiJson, ApiQuery};

pub fn routes() -> Router<ApiState> {
    Router::new()
        .route("/api/articles", get(list))
        .route("/api/articles/mark-all-read", post(mark_all_read))
        .route("/api/articles/{id}", get(detail))
        .route("/api/articles/{id}/read", post(set_read))
        .route("/api/articles/{id}/star", post(set_starred))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ArticleParams {
    view: Option<String>,
    feed_id: Option<String>,
    category_id: Option<String>,
    /// Comma-separated tag ids; a JSON array over a query string is not portable.
    tag_ids: Option<String>,
    ungrouped: Option<bool>,
    limit: Option<i32>,
    offset: Option<i32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FlagBody {
    pub value: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MarkAllBody {
    #[serde(default)]
    pub feed_id: Option<String>,
    #[serde(default)]
    pub category_id: Option<String>,
    #[serde(default)]
    pub tag_ids: Vec<String>,
}

/// `?view=unread&feedId=…&tagIds=a,b&limit=50&offset=0`
async fn list(
    State(state): State<ApiState>,
    ApiQuery(params): ApiQuery<ArticleParams>,
) -> Result<Json<ArticleListResult>, ApiError> {
    let query = ArticleQuery {
        view: parse_view(params.view.as_deref())?,
        feed_id: unit(params.feed_id)?,
        category_id: unit(params.category_id)?,
        tag_ids: split_ids(params.tag_ids)?,
        ungrouped: params.ungrouped.unwrap_or(false),
        limit: params.limit,
        offset: params.offset,
    };
    Ok(Json(state.core.list_articles(&query)?))
}

async fn detail(
    State(state): State<ApiState>,
    Path(id): Path<String>,
) -> Result<Json<ArticleDetail>, ApiError> {
    validate_id(&id, "article id")?;
    // Agents have no window to receive the body event, so this route waits.
    Ok(Json(state.core.get_article_with_body(&id, false).await?))
}

async fn set_read(
    State(state): State<ApiState>,
    Path(id): Path<String>,
    ApiJson(body): ApiJson<FlagBody>,
) -> Result<StatusCode, ApiError> {
    validate_id(&id, "article id")?;
    state.core.set_read(&id, body.value)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn set_starred(
    State(state): State<ApiState>,
    Path(id): Path<String>,
    ApiJson(body): ApiJson<FlagBody>,
) -> Result<StatusCode, ApiError> {
    validate_id(&id, "article id")?;
    state.core.set_starred(&id, body.value)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn mark_all_read(
    State(state): State<ApiState>,
    ApiJson(body): ApiJson<MarkAllBody>,
) -> Result<Json<Value>, ApiError> {
    if let Some(feed_id) = body.feed_id.as_deref() {
        validate_id(feed_id, "feed id")?;
    }
    if let Some(category_id) = body.category_id.as_deref() {
        validate_id(category_id, "group id")?;
    }
    for tag_id in &body.tag_ids {
        validate_id(tag_id, "tag id")?;
    }
    let changed = state.core.mark_all_read(
        body.feed_id.as_deref(),
        body.category_id.as_deref(),
        &body.tag_ids,
    )?;
    Ok(Json(json!({
        "changed": i32::try_from(changed).unwrap_or(i32::MAX)
    })))
}

fn parse_view(value: Option<&str>) -> Result<ArticleView, ApiError> {
    match value.unwrap_or("all") {
        "all" => Ok(ArticleView::All),
        "unread" => Ok(ArticleView::Unread),
        "starred" => Ok(ArticleView::Starred),
        other => Err(ApiError::invalid_input(format!(
            "unknown view '{other}'; use all, unread or starred"
        ))),
    }
}

fn split_ids(value: Option<String>) -> Result<Vec<String>, ApiError> {
    let Some(value) = value else {
        return Ok(Vec::new());
    };
    let ids: Vec<String> = value
        .split(',')
        .map(str::trim)
        .filter(|id| !id.is_empty())
        .map(str::to_string)
        .collect();
    for id in &ids {
        validate_id(id, "tag id")?;
    }
    Ok(ids)
}

fn unit(value: Option<String>) -> Result<Option<String>, ApiError> {
    match value {
        Some(value) if !value.trim().is_empty() => {
            validate_id(value.trim(), "id")?;
            Ok(Some(value.trim().to_string()))
        }
        _ => Ok(None),
    }
}
