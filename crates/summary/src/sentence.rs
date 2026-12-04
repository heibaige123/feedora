//! Sentence segmentation for Chinese and English prose.
//!
//! The boundaries are UAX #29's (`unicode-segmentation`), which already handles the
//! cases a hand-written period scanner gets wrong: decimals (`3.5`), abbreviations
//! followed by a capital, and the CJK terminators `。！？`. Paragraph breaks stay a
//! separate boundary because they end a sentence with no punctuation at all.

use unicode_segmentation::UnicodeSegmentation;

use crate::language::is_cjk;

/// A run-on paragraph with no punctuation at all still has to end somewhere: past
/// this many characters the buffer is flushed. It is a safety valve, not a summary
/// truncation — selected sentences are never cut.
const MAX_SENTENCE_CHARS: usize = 600;

/// Splits text into sentences, dropping fragments that carry no prose (headings
/// like "Share", captions, table cells, a lone "e.g.").
#[must_use]
pub fn split(text: &str) -> Vec<String> {
    let mut sentences = Vec::new();
    for paragraph in text.split(['\n', '\r']) {
        for sentence in paragraph.unicode_sentences() {
            for chunk in chunks(sentence) {
                let trimmed = chunk.trim();
                if meaningful(trimmed) {
                    sentences.push(trimmed.to_string());
                }
            }
        }
    }
    sentences
}

/// One sentence cut at the safety valve. Whole graphemes only, so a combining mark
/// is never separated from its base character.
fn chunks(sentence: &str) -> Vec<&str> {
    if sentence.chars().count() <= MAX_SENTENCE_CHARS {
        return vec![sentence];
    }
    let mut out = Vec::new();
    let mut rest = sentence;
    while rest.chars().count() > MAX_SENTENCE_CHARS {
        let cut = rest
            .char_indices()
            .nth(MAX_SENTENCE_CHARS)
            .map_or(rest.len(), |(index, _)| index);
        out.push(&rest[..cut]);
        rest = &rest[cut..];
    }
    out.push(rest);
    out
}

/// A sentence needs enough letters to carry meaning: eight CJK characters, or about
/// three English words. Anything shorter is a heading, a label or a fragment.
fn meaningful(text: &str) -> bool {
    let mut alnum = 0;
    let mut cjk = 0;
    for ch in text.chars() {
        if is_cjk(ch) {
            cjk += 1;
            alnum += 1;
        } else if ch.is_alphanumeric() {
            alnum += 1;
        }
    }
    if cjk * 2 >= alnum {
        alnum >= 8
    } else {
        alnum >= 12
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_chinese_on_full_stops() {
        let sentences = split(
            "第一句话讲的是本地摘要算法。第二句话解释了它的限制！第三句话用来给整段文字收尾。",
        );
        assert_eq!(sentences.len(), 3);
        assert!(sentences[0].ends_with('。'));
        assert!(sentences[1].ends_with('！'));
    }

    #[test]
    fn splits_english_on_periods_and_question_marks() {
        let sentences = split(
            "TextRank ranks sentences in a graph. It needs no model at all. Does it work offline? Yes, it really does.",
        );
        assert_eq!(sentences.len(), 4);
    }

    #[test]
    fn keeps_decimals_and_versions_whole() {
        let sentences = split(
            "The version 1.5 shipped with a 3.14 constant inside the parser for good measure.",
        );
        assert_eq!(sentences.len(), 1);
    }

    #[test]
    fn drops_headings_and_fragments() {
        let sentences =
            split("Share\nA real sentence that carries enough words to be kept here.\n1.");
        assert_eq!(sentences.len(), 1);
    }

    #[test]
    fn splits_paragraphs_without_punctuation() {
        let sentences = split(
            "A paragraph with enough words to survive the filter\nAnother paragraph with enough words to survive too",
        );
        assert_eq!(sentences.len(), 2);
    }

    #[test]
    fn punctuation_only_text_yields_nothing() {
        assert!(split("……！！！？？？").is_empty());
        assert!(split("").is_empty());
    }
}
