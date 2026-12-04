use std::sync::Arc;

use feedora_core::Core;
use feedora_core::types::{ArticleListResult, ArticleQuery, ArticleSummaryEntry};
use feedora_db::repo::ArticleDetail;
use feedora_shared::{AppError, AppResult};
use tauri::State;

use crate::commands::ensure_id;
use crate::state::AppState;

/// Three rows ahead is what a reader scrolls through before the next page; more
/// would turn one open into a burst of requests.
const MAX_BODY_PREFETCH: usize = 3;

#[tauri::command]
#[specta::specta]
pub async fn articles_list(
    state: State<'_, AppState>,
    query: ArticleQuery,
) -> AppResult<ArticleListResult> {
    state.core.list_articles(&query)
}

/// Returns the article from SQLite and starts the body fetch in the background when
/// the feed only shipped an excerpt. The detail is never held back by the network:
/// `bodyPending` says the text is coming, and `feedora://article-body` delivers it.
#[tauri::command]
#[specta::specta]
pub async fn article_get(
    state: State<'_, AppState>,
    article_id: String,
    include_summary: bool,
) -> AppResult<ArticleDetail> {
    ensure_id(&article_id, "article id")?;
    let detail = state.core.get_article(&article_id, include_summary)?;
    if detail.body_pending {
        spawn_body_fetch(Arc::clone(&state.core), article_id);
    }
    Ok(detail)
}

/// Warms the bodies of the rows the reader is about to open. The core refuses the
/// articles that already have a body, are backing off, or are being fetched right
/// now, so a repeated call costs one SELECT per id.
#[tauri::command]
#[specta::specta]
pub async fn articles_prefetch_bodies(
    state: State<'_, AppState>,
    article_ids: Vec<String>,
) -> AppResult<()> {
    let ids: Vec<String> = article_ids.into_iter().take(MAX_BODY_PREFETCH).collect();
    for article_id in &ids {
        ensure_id(article_id, "article id")?;
    }
    let core = Arc::clone(&state.core);
    tauri::async_runtime::spawn(async move {
        for article_id in ids {
            if let Err(error) = core.ensure_body(&article_id).await {
                tracing::warn!(error = %error.message, article_id, "body prefetch failed");
            }
        }
    });
    Ok(())
}

fn spawn_body_fetch(core: Arc<Core>, article_id: String) {
    tauri::async_runtime::spawn(async move {
        if let Err(error) = core.ensure_body(&article_id).await {
            tracing::warn!(error = %error.message, article_id, "background body fetch failed");
        }
    });
}

#[tauri::command]
#[specta::specta]
pub async fn article_summary_regenerate(
    state: State<'_, AppState>,
    article_id: String,
) -> AppResult<feedora_db::repo::ArticleSummaryView> {
    ensure_id(&article_id, "article id")?;
    state.core.regenerate_summary(&article_id)
}

#[tauri::command]
#[specta::specta]
pub async fn articles_summarize(
    state: State<'_, AppState>,
    article_ids: Vec<String>,
) -> AppResult<Vec<ArticleSummaryEntry>> {
    for article_id in &article_ids {
        ensure_id(article_id, "article id")?;
    }
    state.core.summarize_many(&article_ids)
}

#[tauri::command]
#[specta::specta]
pub async fn article_set_read(
    state: State<'_, AppState>,
    article_id: String,
    read: bool,
) -> AppResult<()> {
    ensure_id(&article_id, "article id")?;
    state.core.set_read(&article_id, read)
}

#[tauri::command]
#[specta::specta]
pub async fn article_set_starred(
    state: State<'_, AppState>,
    article_id: String,
    starred: bool,
) -> AppResult<()> {
    ensure_id(&article_id, "article id")?;
    state.core.set_starred(&article_id, starred)
}

/// Where the reader stopped. Fire-and-forget from the body: the value is only ever
/// read back on the next open, and a write that loses a race costs one scroll.
#[tauri::command]
#[specta::specta]
pub async fn article_set_position(
    state: State<'_, AppState>,
    article_id: String,
    ratio: f64,
) -> AppResult<()> {
    ensure_id(&article_id, "article id")?;
    state.core.set_position(&article_id, ratio)
}

#[tauri::command]
#[specta::specta]
pub async fn articles_mark_all_read(
    state: State<'_, AppState>,
    feed_id: Option<String>,
    category_id: Option<String>,
    tag_ids: Vec<String>,
) -> AppResult<i32> {
    if let Some(feed_id) = feed_id.as_deref() {
        ensure_id(feed_id, "feed id")?;
    }
    if let Some(category_id) = category_id.as_deref() {
        ensure_id(category_id, "group id")?;
    }
    for tag_id in &tag_ids {
        ensure_id(tag_id, "tag id")?;
    }
    let changed = state
        .core
        .mark_all_read(feed_id.as_deref(), category_id.as_deref(), &tag_ids)?;
    Ok(i32::try_from(changed).unwrap_or(i32::MAX))
}

const PREVIEW_LABEL: &str = "preview";

#[derive(Debug, Clone, serde::Deserialize, specta::Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PreviewBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub viewport_height: f64,
}

impl PreviewBounds {
    fn rect(&self, window: &tauri::Window) -> tauri::Rect {
        let scale = window.scale_factor().unwrap_or(1.0);
        let frame_height = window
            .outer_size()
            .map(|size| f64::from(size.height) / scale)
            .unwrap_or(self.viewport_height);
        let inset = titlebar_inset(frame_height, self.viewport_height);

        tauri::Rect {
            position: tauri::LogicalPosition::new(self.x, self.y + inset).into(),
            size: tauri::LogicalSize::new(self.width, self.height).into(),
        }
    }
}

fn titlebar_inset(frame_height: f64, viewport_height: f64) -> f64 {
    if cfg!(target_os = "macos") {
        (frame_height - viewport_height).max(0.0)
    } else {
        0.0
    }
}

#[tauri::command]
#[specta::specta]
pub fn preview_open(window: tauri::Window, url: String, bounds: PreviewBounds) -> AppResult<()> {
    let url = feedora_core::ensure_external_url(&url)?;
    let parsed = url
        .parse()
        .map_err(|_| AppError::invalid_input("Article URL is not a valid address"))?;

    let rect = bounds.rect(&window);

    if let Some(existing) = preview_webview(&window) {
        // The previous preview may still be open: reuse it, but point it at this URL.
        existing.navigate(parsed).map_err(|source| {
            AppError::internal("Could not open the web preview").with_source(source)
        })?;
        return apply_bounds(&existing, rect);
    }

    let builder =
        tauri::webview::WebviewBuilder::new(PREVIEW_LABEL, tauri::WebviewUrl::External(parsed));
    window
        .add_child(builder, rect.position, rect.size)
        .map_err(|source| {
            AppError::internal("Could not open the web preview").with_source(source)
        })?;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn preview_set_bounds(window: tauri::Window, bounds: PreviewBounds) -> AppResult<()> {
    let Some(webview) = preview_webview(&window) else {
        return Ok(());
    };

    apply_bounds(&webview, bounds.rect(&window))
}

#[tauri::command]
#[specta::specta]
pub fn preview_set_visible(window: tauri::Window, visible: bool) -> AppResult<()> {
    let Some(webview) = preview_webview(&window) else {
        return Ok(());
    };

    let outcome = if visible {
        webview.show()
    } else {
        webview.hide()
    };
    outcome.map_err(|source| {
        AppError::internal("Could not toggle preview visibility").with_source(source)
    })
}

#[tauri::command]
#[specta::specta]
pub fn preview_close(window: tauri::Window) -> AppResult<()> {
    let Some(webview) = preview_webview(&window) else {
        return Ok(());
    };

    webview.close().map_err(|source| {
        AppError::internal("Could not close the web preview").with_source(source)
    })?;
    Ok(())
}

fn preview_webview(window: &tauri::Window) -> Option<tauri::Webview> {
    window
        .webviews()
        .into_iter()
        .find(|webview| webview.label() == PREVIEW_LABEL)
}

fn apply_bounds(webview: &tauri::Webview, rect: tauri::Rect) -> AppResult<()> {
    webview.set_bounds(rect).map_err(|source| {
        AppError::internal("Could not resize the preview area").with_source(source)
    })
}

#[cfg(test)]
mod tests {
    use super::titlebar_inset;

    #[test]
    fn titlebar_inset_follows_platform_rule() {
        let expected = if cfg!(target_os = "macos") { 32.0 } else { 0.0 };
        assert_eq!(titlebar_inset(700.0, 668.0), expected);
    }

    #[test]
    fn titlebar_inset_is_zero_without_a_titlebar() {
        assert_eq!(titlebar_inset(700.0, 700.0), 0.0);
        assert_eq!(titlebar_inset(700.0, 712.0), 0.0);
    }
}
