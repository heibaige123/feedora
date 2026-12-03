//! Tuning knobs for the extractive summarizer.
//!
//! Every default here is a deliberate product choice: the reader shows four
//! sentences at most, so a long essay and a short note both read as a glance
//! rather than as a second article.

/// Configuration for one summarizer instance.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SummaryConfig {
    /// Upper bound on selected sentences.
    pub max_sentences: usize,
    /// Upper bound on the characters the selected sentences may add up to. Whole
    /// sentences are never cut to fit, so the result can overshoot by one sentence.
    pub max_chars: usize,
    /// PageRank damping factor.
    pub damping: f64,
    /// PageRank iteration cap.
    pub max_iterations: usize,
    /// PageRank convergence threshold (largest score delta).
    pub tolerance: f64,
    /// Sentence pairs below this cosine similarity get no edge: an edge for every
    /// pair turns the graph into a near-complete one where rank means nothing.
    pub min_similarity: f64,
    /// A candidate is dropped when it is this similar to an already selected one.
    pub dedupe_similarity: f64,
    /// Sentences considered per article; the tail of a very long article is
    /// dropped rather than paying O(n²) for it.
    pub max_sentences_scanned: usize,
    /// Characters considered per article (same reason, and it bounds memory).
    pub max_text_chars: usize,
    /// Share of leading sentences that get the "lead" boost.
    pub lead_ratio: f64,
}

impl Default for SummaryConfig {
    fn default() -> Self {
        Self {
            max_sentences: 4,
            max_chars: 520,
            damping: 0.85,
            max_iterations: 50,
            tolerance: 0.0001,
            min_similarity: 0.08,
            dedupe_similarity: 0.75,
            max_sentences_scanned: 300,
            max_text_chars: 24_000,
            lead_ratio: 0.2,
        }
    }
}

impl SummaryConfig {
    #[must_use]
    pub fn with_max_sentences(mut self, max_sentences: usize) -> Self {
        self.max_sentences = max_sentences.max(1);
        self
    }

    #[must_use]
    pub fn with_max_chars(mut self, max_chars: usize) -> Self {
        self.max_chars = max_chars.max(1);
        self
    }
}
