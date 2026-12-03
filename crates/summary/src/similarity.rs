//! IDF-weighted cosine similarity between sentences.
//!
//! Rarity matters: a word that shows up in every sentence says nothing about which
//! sentence matters, so each term is weighted by `ln(1 + N / (1 + df))` before the
//! cosine is taken. Vectors are sparse and sorted by term id, so a pair costs one
//! merge instead of a full dictionary walk.

use std::collections::HashMap;

/// One sparse tf-idf vector per sentence, plus its length.
pub struct Vectors {
    pub rows: Vec<Vec<(u32, f64)>>,
    pub norms: Vec<f64>,
}

impl Vectors {
    #[must_use]
    pub fn len(&self) -> usize {
        self.rows.len()
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.rows.is_empty()
    }

    /// Cosine similarity in `0.0..=1.0`; `0.0` when either sentence has no weight.
    #[must_use]
    pub fn cosine(&self, a: usize, b: usize) -> f64 {
        let (Some(left), Some(right)) = (self.rows.get(a), self.rows.get(b)) else {
            return 0.0;
        };
        let (Some(norm_a), Some(norm_b)) = (self.norms.get(a), self.norms.get(b)) else {
            return 0.0;
        };
        if *norm_a == 0.0 || *norm_b == 0.0 {
            return 0.0;
        }
        dot(left, right) / (norm_a * norm_b)
    }
}

fn dot(left: &[(u32, f64)], right: &[(u32, f64)]) -> f64 {
    let (mut i, mut j, mut sum) = (0, 0, 0.0);
    while i < left.len() && j < right.len() {
        match left[i].0.cmp(&right[j].0) {
            std::cmp::Ordering::Less => i += 1,
            std::cmp::Ordering::Greater => j += 1,
            std::cmp::Ordering::Equal => {
                sum += left[i].1 * right[j].1;
                i += 1;
                j += 1;
            }
        }
    }
    sum
}

/// Builds the vectors for a whole article: the document frequencies come from the
/// sentence set itself, which is what makes this an extractive corpus model rather
/// than a fixed word list.
#[must_use]
pub fn build(tokens: &[Vec<String>]) -> Vectors {
    let (ids, vocabulary) = assign_ids(tokens);
    let total = tokens.len().max(1) as f64;
    let mut document_frequency = vec![0u32; vocabulary];
    for sentence in &ids {
        for (id, _) in sentence {
            document_frequency[*id as usize] += 1;
        }
    }
    let idf: Vec<f64> = document_frequency
        .iter()
        .map(|df| (1.0 + total / (1.0 + f64::from(*df))).ln())
        .collect();

    let mut rows = Vec::with_capacity(ids.len());
    let mut norms = Vec::with_capacity(ids.len());
    for sentence in &ids {
        let weight = if sentence.is_empty() {
            0.0
        } else {
            1.0 / sentence.len() as f64
        };
        let row: Vec<(u32, f64)> = sentence
            .iter()
            .map(|(id, count)| (*id, f64::from(*count) * weight * idf[*id as usize]))
            .collect();
        norms.push(
            row.iter()
                .map(|(_, value)| value * value)
                .sum::<f64>()
                .sqrt(),
        );
        rows.push(row);
    }

    Vectors { rows, norms }
}

/// Term ids in first-seen order (deterministic), with per-sentence counts sorted
/// by id so `dot` can merge.
fn assign_ids(tokens: &[Vec<String>]) -> (Vec<Vec<(u32, u32)>>, usize) {
    let mut vocabulary: HashMap<&str, u32> = HashMap::new();
    let mut next = 0u32;
    let mut ids = Vec::with_capacity(tokens.len());

    for sentence in tokens {
        let mut counts: HashMap<u32, u32> = HashMap::new();
        for token in sentence {
            let id = match vocabulary.get(token.as_str()) {
                Some(id) => *id,
                None => {
                    let id = next;
                    vocabulary.insert(token.as_str(), id);
                    next += 1;
                    id
                }
            };
            *counts.entry(id).or_insert(0) += 1;
        }
        let mut row: Vec<(u32, u32)> = counts.into_iter().collect();
        row.sort_unstable_by_key(|(id, _)| *id);
        ids.push(row);
    }

    (ids, next as usize)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tokens(sentences: &[&[&str]]) -> Vec<Vec<String>> {
        sentences
            .iter()
            .map(|sentence| sentence.iter().map(|word| (*word).to_string()).collect())
            .collect()
    }

    #[test]
    fn identical_sentences_are_fully_similar() {
        let vectors = build(&tokens(&[&["graph", "rank"], &["graph", "rank"]]));
        assert!((vectors.cosine(0, 1) - 1.0).abs() < 1e-9);
    }

    #[test]
    fn disjoint_sentences_are_not_similar() {
        let vectors = build(&tokens(&[&["graph", "rank"], &["banana", "bread"]]));
        assert_eq!(vectors.cosine(0, 1), 0.0);
    }

    #[test]
    fn rare_words_weigh_more_than_common_ones() {
        let vectors = build(&tokens(&[
            &["graph", "rank", "common"],
            &["graph", "rank", "common"],
            &["banana", "common"],
        ]));
        // 0 and 2 share only the common word, so they must stay far apart.
        assert!(vectors.cosine(0, 2) < 0.5, "{}", vectors.cosine(0, 2));
    }

    #[test]
    fn empty_sentences_never_panic() {
        let vectors = build(&tokens(&[&[], &["graph"]]));
        assert_eq!(vectors.cosine(0, 1), 0.0);
        assert_eq!(vectors.cosine(7, 9), 0.0);
    }
}
