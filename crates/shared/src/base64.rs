//! Base64 for the places that embed bytes in text: a favicon data URL and the
//! agent API's token/endpoint files.
//!
//! The engine is `base64`'s standard alphabet with padding, which is what RFC 4648
//! and every `data:` URL reader expects.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;

pub fn encode(input: &[u8]) -> String {
    STANDARD.encode(input)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_rfc_vectors() {
        assert_eq!(encode(b""), "");
        assert_eq!(encode(b"f"), "Zg==");
        assert_eq!(encode(b"fo"), "Zm8=");
        assert_eq!(encode(b"foo"), "Zm9v");
        assert_eq!(encode(b"foob"), "Zm9vYg==");
        assert_eq!(encode(b"fooba"), "Zm9vYmE=");
        assert_eq!(encode(b"foobar"), "Zm9vYmFy");
    }

    #[test]
    fn encodes_all_byte_values() {
        let bytes: Vec<u8> = (0..=255u8).collect();
        let encoded = encode(&bytes);
        assert_eq!(encoded.len(), 256usize.div_ceil(3) * 4);
        assert!(encoded.ends_with("=="), "two bytes of padding");
    }
}
