pub mod app;
pub mod articles;
pub mod feeds;
pub mod taxonomy;
pub mod transfer;
pub mod tray;

use feedora_shared::AppResult;

pub fn ensure_id(value: &str, label: &str) -> AppResult<()> {
    feedora_shared::validate_id(value, label)
}
