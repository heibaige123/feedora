use axum::Json;
use axum::Router;
use axum::extract::State;
use axum::routing::get;
use serde::Serialize;

use crate::ApiState;
use crate::error::ApiError;

pub fn routes() -> Router<ApiState> {
    Router::new()
        .route("/api/version", get(version))
        .route("/api/counts", get(counts))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct VersionInfo {
    name: &'static str,
    version: String,
    schema_version: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AgentCounts {
    unread: i32,
    starred: i32,
    total: i32,
    per_feed: Vec<FeedCountBody>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FeedCountBody {
    feed_id: String,
    unread: i32,
}

async fn version(State(state): State<ApiState>) -> Result<Json<VersionInfo>, ApiError> {
    Ok(Json(VersionInfo {
        name: state.name,
        version: state.version.to_string(),
        schema_version: state.core.db().schema_version()?,
    }))
}

async fn counts(State(state): State<ApiState>) -> Result<Json<AgentCounts>, ApiError> {
    let counts = state.core.counts()?;
    // The app needs only the scalars; agents asked for the per-feed breakdown on this
    // endpoint, so it is paid for here instead of on every article list in the UI.
    let per_feed = state.core.per_feed_unread()?;
    Ok(Json(AgentCounts {
        unread: counts.unread,
        starred: counts.starred,
        total: counts.total,
        per_feed: per_feed
            .into_iter()
            .map(|count| FeedCountBody {
                feed_id: count.feed_id,
                unread: count.unread,
            })
            .collect(),
    }))
}
