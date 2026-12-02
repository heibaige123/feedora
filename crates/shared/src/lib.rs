#![deny(unsafe_code)]

pub mod base64;
pub mod error;
pub mod id;
pub mod text;
pub mod time;
pub mod url;

pub use base64::encode as encode_base64;
pub use error::{AppError, AppErrorCode, AppResult};
pub use id::{new_id, sha256_hex, validate_id};
pub use text::{collapse_whitespace, excerpt};
pub use time::{iso_after_minutes, iso_from_unix_millis, now_utc_iso};
pub use url::{canonical_url_hash, normalize_http_url};
