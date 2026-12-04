pub mod app;
pub mod articles;
pub mod feeds;
pub mod taxonomy;
pub mod transfer;
pub mod tray;

use feedora_shared::{AppError, AppResult};

pub fn ensure_id(value: &str, label: &str) -> AppResult<()> {
    feedora_shared::validate_id(value, label)
}

/// Runs a long database job on a blocking thread.
///
/// SQLite is synchronous and the library holds one connection behind one mutex, so a
/// `VACUUM` or a restore executed on an async worker holds both for its whole duration
/// — every other command then queues on that connection. `spawn_blocking` keeps the
/// async pool free while the work still owns the connection it needs.
pub async fn off_thread<T, F>(core: std::sync::Arc<feedora_core::Core>, work: F) -> AppResult<T>
where
    T: Send + 'static,
    F: FnOnce(&feedora_core::Core) -> AppResult<T> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(move || work(&core))
        .await
        .unwrap_or_else(|source| {
            Err(AppError::internal("A background task did not finish").with_source(source))
        })
}
