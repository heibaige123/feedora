#![deny(unsafe_code)]

//! Local, offline extractive summarization.
//!
//! TextRank over sentence vectors: no model files, no network, no LLM. The host
//! feeds plain text (already extracted by Readability and sanitized) and gets back
//! sentences that were copied out of that text, in reading order.

pub mod config;
pub mod extract;
pub mod language;
pub mod sentence;
pub mod similarity;
pub mod textrank;
pub mod tokenizer;

#[cfg(test)]
mod tests;

pub use config::SummaryConfig;
pub use extract::{ALGORITHM, Summarizer, Summary};
pub use language::Language;
pub use tokenizer::warm_up;
