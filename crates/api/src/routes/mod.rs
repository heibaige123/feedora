mod app;
mod articles;
mod feeds;
mod taxonomy;
mod transfer;

use axum::Router;
use axum::extract::{DefaultBodyLimit, State};
use axum::middleware;
use axum::routing::get;
use tower_http::trace::TraceLayer;

use crate::ApiState;
use crate::auth;
use crate::error::ApiError;

/// OPML imports are capped at 10 MiB by the importer; the extra megabyte is JSON overhead.
const MAX_BODY_BYTES: usize = 12 * 1024 * 1024;

pub fn router(state: ApiState) -> Router {
    Router::new()
        .merge(app::routes())
        .merge(feeds::routes())
        .merge(articles::routes())
        .merge(taxonomy::routes())
        .merge(transfer::routes())
        .route("/api", get(index))
        .fallback(not_found)
        // One span per request: method, path, status and latency in the rotating log.
        // The token and write guards stay below it and keep their own messages.
        .layer(TraceLayer::new_for_http())
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
        // Layer order is outer to inner: the token first, then the write switch, so a
        // request without the token cannot probe whether writes are enabled.
        .layer(middleware::from_fn_with_state(
            state.clone(),
            auth::write_guard,
        ))
        .layer(middleware::from_fn_with_state(state.clone(), auth::guard))
        .with_state(state)
}

async fn index(State(state): State<ApiState>) -> axum::Json<serde_json::Value> {
    axum::Json(serde_json::json!({
        "name": "Feedora agent API",
        "docs": "skills/feedora-assistant/references/api.md",
        // Discoverable so a refused write is not a mystery: `false` means every
        // non-GET is answered with 403 until the reader flips the switch.
        "writesEnabled": state.core.agent_writes_allowed().unwrap_or(false),
        "endpoints": [
            "GET /api/version",
            "GET /api/counts",
            "GET /api/feeds",
            "POST /api/feeds/discover",
            "POST /api/feeds",
            "DELETE /api/feeds/{id}",
            "POST /api/feeds/{id}/refresh",
            "POST /api/feeds/refresh",
            "GET /api/feeds/{id}/icon",
            "POST /api/feeds/{id}/group",
            "POST /api/feeds/{id}/tags",
            "POST /api/feeds/reorder",
            "GET /api/groups",
            "POST /api/groups",
            "PATCH /api/groups/{id}",
            "DELETE /api/groups/{id}",
            "POST /api/groups/reorder",
            "GET /api/tags",
            "PATCH /api/tags/{id}",
            "DELETE /api/tags/{id}",
            "GET /api/articles",
            "GET /api/articles/{id}",
            "POST /api/articles/{id}/read",
            "POST /api/articles/{id}/star",
            "POST /api/articles/mark-all-read",
            "GET /api/opml",
            "POST /api/opml"
        ]
    }))
}

async fn not_found() -> ApiError {
    ApiError::not_found()
}
