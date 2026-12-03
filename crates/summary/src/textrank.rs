//! PageRank over the sentence graph, the ranking half of TextRank.
//!
//! A sentence that is similar to many well-connected sentences collects rank; the
//! damping factor keeps a single hub from owning the result. Edges below
//! `min_similarity` are never added, so the graph stays sparse and rank keeps its
//! meaning.

use crate::config::SummaryConfig;
use crate::similarity::Vectors;

/// Weighted undirected graph over sentences.
pub struct Graph {
    size: usize,
    weights: Vec<f64>,
    outgoing: Vec<f64>,
}

impl Graph {
    /// Builds the graph, adding an edge for every pair at or above the threshold.
    #[must_use]
    pub fn from_vectors(vectors: &Vectors, min_similarity: f64) -> Self {
        let size = vectors.len();
        let mut graph = Self {
            size,
            weights: vec![0.0; size * size],
            outgoing: vec![0.0; size],
        };

        for left in 0..size {
            for right in (left + 1)..size {
                let similarity = vectors.cosine(left, right);
                if similarity >= min_similarity {
                    graph.link(left, right, similarity);
                }
            }
        }
        graph
    }

    fn link(&mut self, left: usize, right: usize, weight: f64) {
        self.weights[left * self.size + right] = weight;
        self.weights[right * self.size + left] = weight;
        self.outgoing[left] += weight;
        self.outgoing[right] += weight;
    }

    /// Returns one score per sentence, summing to 1.0 for a connected graph.
    #[must_use]
    pub fn rank(&self, config: &SummaryConfig) -> Vec<f64> {
        let size = self.size;
        if size == 0 {
            return Vec::new();
        }
        let initial = 1.0 / size as f64;
        let mut scores = vec![initial; size];

        for _ in 0..config.max_iterations {
            let next = self.step(&scores, config.damping);
            let delta = scores
                .iter()
                .zip(&next)
                .map(|(old, new)| (old - new).abs())
                .fold(0.0_f64, f64::max);
            scores = next;
            if delta < config.tolerance {
                break;
            }
        }
        scores
    }

    fn step(&self, scores: &[f64], damping: f64) -> Vec<f64> {
        let size = self.size;
        let base = (1.0 - damping) / size as f64;
        let mut next = vec![base; size];

        for source in 0..size {
            let score = scores.get(source).copied().unwrap_or(0.0);
            let total = self.outgoing.get(source).copied().unwrap_or(0.0);
            if total == 0.0 {
                // A dangling sentence has no edges to follow: spread its rank so
                // the totals stay constant.
                let share = damping * score / size as f64;
                for value in &mut next {
                    *value += share;
                }
                continue;
            }
            let share = damping * score / total;
            let row = &self.weights[source * size..(source + 1) * size];
            for (target, weight) in row.iter().enumerate() {
                if *weight > 0.0 {
                    next[target] += share * weight;
                }
            }
        }
        next
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::similarity;

    fn vectors(rows: &[&[&str]]) -> Vectors {
        let tokens: Vec<Vec<String>> = rows
            .iter()
            .map(|row| row.iter().map(|word| (*word).to_string()).collect())
            .collect();
        similarity::build(&tokens)
    }

    #[test]
    fn central_sentence_outranks_a_leaf() {
        let graph = Graph::from_vectors(
            &vectors(&[
                &["graph", "rank", "sentence"],
                &["graph", "rank", "sentence", "node"],
                &["banana", "bread", "oven"],
            ]),
            0.05,
        );
        let scores = graph.rank(&SummaryConfig::default());
        assert!(scores[0] > scores[2], "{scores:?}");
        assert!(scores[1] > scores[2], "{scores:?}");
    }

    #[test]
    fn scores_stay_finite_with_no_edges() {
        let graph = Graph::from_vectors(&vectors(&[&["banana"], &["bread"], &["oven"]]), 0.5);
        let scores = graph.rank(&SummaryConfig::default());
        assert_eq!(scores.len(), 3);
        assert!(scores.iter().all(|score| score.is_finite() && *score > 0.0));
    }

    #[test]
    fn empty_graph_ranks_to_nothing() {
        let graph = Graph::from_vectors(&vectors(&[]), 0.1);
        assert!(graph.rank(&SummaryConfig::default()).is_empty());
    }
}
