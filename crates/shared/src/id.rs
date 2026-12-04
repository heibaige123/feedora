use sha2::{Digest, Sha256};

use crate::{AppError, AppResult};

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

/// Application-generated ids are UUIDs or sha256 hex without separators, so anything outside
/// `[A-Za-z0-9-]` is a caller bug worth rejecting before it reaches SQL.
pub fn validate_id(value: &str, label: &str) -> AppResult<()> {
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

pub fn sha256_hex(input: &str) -> String {
    const_hex::encode(Sha256::digest(input.as_bytes()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha256_matches_known_vector() {
        assert_eq!(
            sha256_hex("abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn id_validation_accepts_generated_ids() {
        assert!(validate_id(&new_id(), "feed id").is_ok());
        assert!(validate_id(&sha256_hex("a"), "feed id").is_ok());
    }

    #[test]
    fn id_validation_rejects_quotes_and_spaces() {
        assert!(validate_id("' OR 1=1 --", "feed id").is_err());
        assert!(validate_id("has space", "feed id").is_err());
        assert!(validate_id("", "feed id").is_err());
        assert!(validate_id(&"a".repeat(65), "feed id").is_err());
    }

    #[test]
    fn ids_are_unique_and_lowercase() {
        let a = new_id();
        let b = new_id();
        assert_ne!(a, b);
        assert_eq!(a, a.to_lowercase());
        assert_eq!(a.len(), 36);
    }
}
