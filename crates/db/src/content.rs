//! How an article body is stored.
//!
//! Sanitised HTML is text the reader only ever displays, so it is stored gzipped:
//! a body shrinks about 4x, and decoding one costs tens of microseconds — invisible
//! next to turning the same string into a document.
//!
//! This module is deliberately the only place that knows about the encoding. The
//! rest of the app writes a `&str` and reads the same `&str` back, which matters:
//! `article_summaries.content_hash` is `sha256(body)`, so a caller that saw the
//! compressed bytes instead would invalidate every cached summary on every open.

use std::io::{Read, Write};

use feedora_shared::AppError;
use feedora_shared::AppResult;
use rusqlite::{Connection, params};

use crate::db_error;

/// Rows converted per statement: one body can be tens of kilobytes, so the
/// backfill walks the table in slices instead of holding a library in memory.
const BACKFILL_CHUNK: i64 = 200;

pub(crate) const PLAIN: &str = "plain";
pub(crate) const GZIP: &str = "gzip";

/// The bytes to store for this body, with the encoding marker that describes them.
pub(crate) fn encode(html: &str) -> AppResult<(Vec<u8>, &'static str)> {
    Ok((gzip(html.as_bytes())?, GZIP))
}

/// The text a body was stored from. `plain` is not an error: it is what a row holds
/// before the backfill reaches it, and what a row written without an encoding holds.
pub(crate) fn decode(bytes: &[u8], encoding: &str) -> AppResult<String> {
    if encoding == GZIP {
        return gunzip(bytes);
    }
    String::from_utf8(bytes.to_vec()).map_err(|source| {
        AppError::database("The stored article body is not valid UTF-8").with_source(source)
    })
}

/// Converts every `plain` body to gzip. Idempotent: rows already converted no longer
/// match, which is what lets the migration run this inside its own transaction.
pub(crate) fn backfill(conn: &Connection) -> AppResult<usize> {
    let mut converted = 0usize;
    loop {
        let rows = plain_rows(conn)?;
        if rows.is_empty() {
            return Ok(converted);
        }
        for (article_id, body) in rows {
            let text = String::from_utf8(body).map_err(|source| {
                AppError::database("The stored article body is not valid UTF-8").with_source(source)
            })?;
            conn.execute(
                "UPDATE article_contents SET body = ?2, encoding = ?3 WHERE article_id = ?1",
                params![article_id, gzip(text.as_bytes())?, GZIP],
            )
            .map_err(db_error("Could not compress the stored article body"))?;
            converted += 1;
        }
    }
}

fn plain_rows(conn: &Connection) -> AppResult<Vec<(String, Vec<u8>)>> {
    let mut statement = conn
        .prepare("SELECT article_id, body FROM article_contents WHERE encoding = ?1 LIMIT ?2")
        .map_err(db_error("Could not read the stored article bodies"))?;
    let rows = statement
        .query_map(params![PLAIN, BACKFILL_CHUNK], |row| {
            Ok((row.get(0)?, row.get(1)?))
        })
        .map_err(db_error("Could not read the stored article bodies"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error("Could not read the stored article bodies"))?;
    Ok(rows)
}

fn gzip(bytes: &[u8]) -> AppResult<Vec<u8>> {
    let mut encoder = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
    encoder.write_all(bytes).map_err(|source| {
        AppError::internal("Could not compress the article body").with_source(source)
    })?;
    encoder.finish().map_err(|source| {
        AppError::internal("Could not compress the article body").with_source(source)
    })
}

fn gunzip(bytes: &[u8]) -> AppResult<String> {
    let mut out = String::new();
    flate2::read::GzDecoder::new(bytes)
        .read_to_string(&mut out)
        .map_err(|source| {
            AppError::database("The stored article body is not readable").with_source(source)
        })?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_body_survives_the_round_trip() {
        let html = format!("<p>{}</p>", "正文 and text. ".repeat(200));
        let (bytes, encoding) = encode(&html).expect("encode");
        assert_eq!(encoding, GZIP);
        assert!(
            bytes.len() < html.len() / 2,
            "{} vs {}",
            bytes.len(),
            html.len()
        );
        assert_eq!(decode(&bytes, encoding).expect("decode"), html);
    }

    #[test]
    fn plain_bytes_still_read_back() {
        assert_eq!(decode(b"<p>x</p>", PLAIN).expect("decode"), "<p>x</p>");
    }

    #[test]
    fn a_broken_body_is_an_error_not_a_panic() {
        let error = decode(b"not gzip at all", GZIP).expect_err("must fail");
        assert_eq!(error.code, feedora_shared::AppErrorCode::Database);
    }

    #[test]
    fn empty_bodies_round_trip() {
        let (bytes, encoding) = encode("").expect("encode");
        assert_eq!(decode(&bytes, encoding).expect("decode"), "");
    }
}
