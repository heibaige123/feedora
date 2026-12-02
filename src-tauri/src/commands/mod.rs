pub mod app;
pub mod articles;
pub mod feeds;
pub mod taxonomy;
pub mod transfer;

use feedora_shared::{AppError, AppResult};

pub fn ensure_id(value: &str, label: &str) -> AppResult<()> {
    let valid = !value.is_empty()
        && value.len() <= 64
        && value
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '-');
    if valid {
        Ok(())
    } else {
        Err(AppError::invalid_input(format!("invalid {label} format")))
    }
}
