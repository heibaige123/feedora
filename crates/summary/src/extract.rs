//! The extractive summarizer: sentences in, the most representative sentences out.
//!
//! Nothing here rewrites text. Every sentence in a [`Summary`] is a sentence of the
//! article, in the order the author wrote them, which is what makes the output
//! trustworthy offline and cheap to cache.

use std::collections::HashSet;
use std::time::Instant;

use crate::config::SummaryConfig;
use crate::language::Language;
use crate::sentence;
use crate::similarity::{self, Vectors};
use crate::textrank::Graph;
use crate::tokenizer;

/// Version stamp written next to cached summaries: bump it whenever the algorithm
/// changes, because an old cache would otherwise keep serving the old output.
/// Bumped when the text pipeline changes in a way that changes the selected
/// sentences. v2: UAX #29 sentence boundaries and the ISO stopword lists.
pub const ALGORITHM: &str = "textrank-v2";

/// One summarization result.
#[derive(Debug, Clone, PartialEq)]
pub struct Summary {
    /// Selected sentences, joined in reading order.
    pub text: String,
    /// The same sentences, unmodified.
    pub sentences: Vec<String>,
    pub language: Language,
    /// Sentences the algorithm looked at.
    pub sentence_count: usize,
    pub algorithm: &'static str,
    pub processing_time_ms: u64,
}

impl Summary {
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.sentences.is_empty()
    }

    fn empty(language: Language, sentence_count: usize, elapsed_ms: u64) -> Self {
        Self {
            text: String::new(),
            sentences: Vec::new(),
            language,
            sentence_count,
            algorithm: ALGORITHM,
            processing_time_ms: elapsed_ms,
        }
    }
}

/// A configured summarizer; cheap to clone and safe to share.
#[derive(Debug, Clone, Copy, Default)]
pub struct Summarizer {
    config: SummaryConfig,
}

impl Summarizer {
    #[must_use]
    pub fn new(config: SummaryConfig) -> Self {
        Self { config }
    }

    #[must_use]
    pub fn config(&self) -> SummaryConfig {
        self.config
    }

    /// Summarizes plain text (no HTML). `title` only steers the ranking: sentences
    /// that share the title's words score higher.
    #[must_use]
    pub fn summarize(&self, title: &str, text: &str) -> Summary {
        let started = Instant::now();
        let language = Language::detect(text);
        let sentences = self.collect(text);
        let elapsed = || started.elapsed().as_millis() as u64;

        if sentences.is_empty() {
            return Summary::empty(language, 0, elapsed());
        }
        if self.is_short(&sentences, text) {
            let indices = short_indices(&sentences, self.config.max_sentences);
            return self.build(language, &sentences, &indices, elapsed());
        }

        let tokens: Vec<Vec<String>> = sentences
            .iter()
            .map(|line| tokenizer::tokenize(line))
            .collect();
        let usable: Vec<usize> = (0..sentences.len())
            .filter(|index| tokens.get(*index).is_some_and(|row| !row.is_empty()))
            .collect();
        if usable.is_empty() {
            // Nothing to rank on: the opening lines are the honest fallback.
            let fallback: Vec<usize> = (0..sentences.len().min(2)).collect();
            return self.build(language, &sentences, &fallback, elapsed());
        }

        let vectors = similarity::build(&tokens);
        let lengths: Vec<usize> = sentences.iter().map(|line| line.chars().count()).collect();
        let scores = self.score(title, &tokens, &vectors, &usable);
        let chosen = self.pick(&scores, &vectors, &lengths);
        self.build(language, &sentences, &chosen, elapsed())
    }

    /// Splits, caps and trims the body once, so every later step works on the same
    /// bounded list.
    fn collect(&self, text: &str) -> Vec<String> {
        let capped = truncate(text, self.config.max_text_chars);
        let mut sentences = sentence::split(&capped);
        sentences.truncate(self.config.max_sentences_scanned);
        sentences
    }

    fn is_short(&self, sentences: &[String], text: &str) -> bool {
        sentences.len() <= 3 || text.chars().count() < 240
    }

    /// PageRank, then the three boosts that beat a plain graph: title overlap, the
    /// lead window, and a gentle decay from the top.
    fn score(
        &self,
        title: &str,
        tokens: &[Vec<String>],
        vectors: &Vectors,
        usable: &[usize],
    ) -> Vec<(usize, f64)> {
        let graph = Graph::from_vectors(vectors, self.config.min_similarity);
        let ranks = graph.rank(&self.config);
        let title_tokens: HashSet<String> = tokenizer::tokenize(title).into_iter().collect();
        let total = tokens.len().max(1) as f64;
        let lead_end = ((tokens.len() as f64) * self.config.lead_ratio).ceil() as usize;

        usable
            .iter()
            .map(|index| {
                let rank = ranks.get(*index).copied().unwrap_or(0.0);
                let overlap = title_overlap(tokens.get(*index), &title_tokens);
                let lead = if *index < lead_end { 1.0 } else { 0.0 };
                let position = 1.0 - (*index as f64 / total);
                let adjusted = rank * (1.0 + 0.35 * overlap + 0.2 * lead + 0.1 * position);
                (*index, adjusted)
            })
            .collect()
    }

    /// Highest score first, skipping near-duplicates and stopping at the sentence
    /// and character budgets. The result is returned in reading order.
    fn pick(&self, scores: &[(usize, f64)], vectors: &Vectors, lengths: &[usize]) -> Vec<usize> {
        let mut ranked: Vec<(usize, f64)> = scores.to_vec();
        ranked.sort_by(|left, right| {
            right
                .1
                .total_cmp(&left.1)
                .then_with(|| left.0.cmp(&right.0))
        });

        let target = self.target(ranked.len());
        let mut chosen: Vec<usize> = Vec::with_capacity(target);
        let mut chars = 0usize;

        for (index, _) in ranked {
            if chosen.len() >= target {
                break;
            }
            let sentence_len = lengths.get(index).copied().unwrap_or(0);
            if !chosen.is_empty() && chars + sentence_len > self.config.max_chars {
                continue;
            }
            if chosen
                .iter()
                .any(|other| vectors.cosine(*other, index) >= self.config.dedupe_similarity)
            {
                continue;
            }
            chars += sentence_len;
            chosen.push(index);
        }

        chosen.sort_unstable();
        chosen
    }

    /// How many sentences this article deserves: short pieces read as two, long
    /// ones cap at the configured maximum.
    fn target(&self, candidates: usize) -> usize {
        let scaled = candidates.div_ceil(8).max(2);
        scaled.min(self.config.max_sentences).min(candidates)
    }

    fn build(
        &self,
        language: Language,
        sentences: &[String],
        indices: &[usize],
        elapsed_ms: u64,
    ) -> Summary {
        let picked: Vec<String> = indices
            .iter()
            .filter_map(|index| sentences.get(*index).cloned())
            .collect();
        Summary {
            text: join(&picked),
            sentences: picked,
            language,
            sentence_count: sentences.len(),
            algorithm: ALGORITHM,
            processing_time_ms: elapsed_ms,
        }
    }
}

/// A short article is its own summary, but an exact repeat is still noise.
fn short_indices(sentences: &[String], max: usize) -> Vec<usize> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for (index, line) in sentences.iter().enumerate() {
        if out.len() >= max {
            break;
        }
        if seen.insert(line.as_str()) {
            out.push(index);
        }
    }
    out
}

fn title_overlap(sentence: Option<&Vec<String>>, title_tokens: &HashSet<String>) -> f64 {
    let Some(sentence) = sentence else {
        return 0.0;
    };
    if title_tokens.is_empty() {
        return 0.0;
    }
    let hits = sentence
        .iter()
        .filter(|token| title_tokens.contains(*token))
        .count();
    hits as f64 / title_tokens.len() as f64
}

fn join(sentences: &[String]) -> String {
    let mut out = String::new();
    for sentence in sentences {
        // Chinese sentences butt against each other; English needs the space.
        let needs_space = out.chars().last().is_some_and(|last| last.is_ascii());
        if needs_space {
            out.push(' ');
        }
        out.push_str(sentence);
    }
    out
}

fn truncate(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        return text.to_string();
    }
    text.chars().take(max_chars).collect()
}
