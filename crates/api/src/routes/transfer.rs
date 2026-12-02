use axum::body::Bytes;
use axum::extract::State;
use axum::http::header;
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use feedora_core::types::ImportSummary;

use crate::ApiState;
use crate::error::ApiError;

/// 10 MiB is the importer's own cap (`AGENTS.md` §6: external documents are untrusted).
const MAX_OPML_BYTES: usize = 10 * 1024 * 1024;

pub fn routes() -> Router<ApiState> {
    Router::new().route("/api/opml", get(export).post(import))
}

async fn export(State(state): State<ApiState>) -> Result<Response, ApiError> {
    let xml = state.core.export_opml()?;
    Ok(([(header::CONTENT_TYPE, "text/xml; charset=utf-8")], xml).into_response())
}

/// Raw XML body, so `curl --data-binary @feeds.opml` works without wrapping it in JSON.
async fn import(
    State(state): State<ApiState>,
    body: Bytes,
) -> Result<Json<ImportSummary>, ApiError> {
    if body.len() > MAX_OPML_BYTES {
        return Err(ApiError::invalid_input("OPML file is too large"));
    }
    let xml = std::str::from_utf8(&body)
        .map_err(|_| ApiError::invalid_input("OPML must be UTF-8 text"))?;
    Ok(Json(state.core.import_opml(xml)?))
}
