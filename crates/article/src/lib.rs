#![deny(unsafe_code)]

pub mod extract;
pub mod text;

pub use extract::extract_readable;
pub use text::{sanitize_body, to_plain_text, word_count};
