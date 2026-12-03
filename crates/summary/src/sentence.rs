//! Sentence segmentation for Chinese and English prose.
//!
//! The plain text arrives from Readability through `to_plain_text`, so paragraphs
//! are already collapsed into one line; every boundary this module finds is either
//! a terminator or a paragraph break.

use crate::language::is_cjk;

/// A run-on paragraph with no punctuation at all still has to end somewhere: past
/// this many characters the buffer is flushed. It is a safety valve, not a summary
/// truncation — selected sentences are never cut.
const MAX_SENTENCE_CHARS: usize = 600;

const CLOSERS: &[char] = &['”', '’', '」', '』', '）', ')', '"', '\'', '】', '》'];

/// Splits text into sentences, dropping fragments that carry no prose (headings
/// like "Share", captions, table cells, a lone "e.g.").
#[must_use]
pub fn split(text: &str) -> Vec<String> {
    let mut sentences = Vec::new();
    let mut current = String::new();
    let mut chars = text.chars().peekable();

    while let Some(ch) = chars.next() {
        match ch {
            '\n' | '\r' => flush(&mut current, &mut sentences),
            '。' | '！' | '？' | '；' | '!' | '?' | ';' | '…' | '．' => {
                current.push(ch);
                while chars.peek().is_some_and(|next| CLOSERS.contains(next)) {
                    if let Some(closer) = chars.next() {
                        current.push(closer);
                    }
                }
                flush(&mut current, &mut sentences);
            }
            '.' => {
                current.push(ch);
                // "3.5" and "v1.2" keep going: a terminator after a digit is a decimal.
                let next = chars.peek().copied();
                let boundary =
                    next.is_none_or(|next| next.is_whitespace() || CLOSERS.contains(&next));
                if boundary
                    && !current
                        .chars()
                        .rev()
                        .nth(1)
                        .is_some_and(|prev| prev.is_ascii_digit())
                {
                    flush(&mut current, &mut sentences);
                }
            }
            _ => {
                current.push(ch);
                if current.chars().count() >= MAX_SENTENCE_CHARS {
                    flush(&mut current, &mut sentences);
                }
            }
        }
    }

    flush(&mut current, &mut sentences);
    sentences
}

fn flush(current: &mut String, out: &mut Vec<String>) {
    let sentence = current.trim();
    if meaningful(sentence) {
        out.push(sentence.to_string());
    }
    current.clear();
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
