//! Tokenization: jieba for CJK runs, `unicode-segmentation` for the rest.
//!
//! One sentence can mix both ("TextRank 是一种图排序算法"), so the text is walked
//! once and each run goes to the tokenizer that owns it.

use std::collections::HashSet;
use std::sync::OnceLock;

use jieba_rs::Jieba;
use unicode_segmentation::UnicodeSegmentation;

use crate::language::is_cjk;

/// Loaded on first use: the dictionary is ~5 MB of embedded data and takes a beat
/// to build, so the host warms it up on a background thread at startup.
static JIEBA: OnceLock<Jieba> = OnceLock::new();

fn jieba() -> &'static Jieba {
    JIEBA.get_or_init(Jieba::new)
}

/// Builds the segmentation dictionary ahead of the first article open.
pub fn warm_up() {
    let _ = jieba();
}

/// Tokens that carry meaning: punctuation, stopwords, bare digits and single CJK
/// characters are dropped, so two sentences are compared on their content words.
#[must_use]
pub fn tokenize(text: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut cjk_run = String::new();
    let mut latin_run = String::new();

    for ch in text.chars() {
        if is_cjk(ch) {
            push_latin(&mut latin_run, &mut tokens);
            cjk_run.push(ch);
        } else if ch.is_alphanumeric() || ch == '\'' || ch == '-' {
            push_cjk(&mut cjk_run, &mut tokens);
            latin_run.push(ch);
        } else {
            push_cjk(&mut cjk_run, &mut tokens);
            push_latin(&mut latin_run, &mut tokens);
        }
    }
    push_cjk(&mut cjk_run, &mut tokens);
    push_latin(&mut latin_run, &mut tokens);
    tokens
}

fn push_cjk(run: &mut String, tokens: &mut Vec<String>) {
    if run.is_empty() {
        return;
    }
    for word in jieba().cut(run, false) {
        let word = word.trim();
        if word.chars().count() >= 2 && !zh_stopwords().contains(word) {
            tokens.push(word.to_string());
        }
    }
    run.clear();
}

fn push_latin(run: &mut String, tokens: &mut Vec<String>) {
    if run.is_empty() {
        return;
    }
    for word in run.unicode_words() {
        let lowered = word.to_lowercase();
        let keep = lowered.chars().count() >= 2
            && lowered.chars().any(char::is_alphabetic)
            && !en_stopwords().contains(lowered.as_str());
        if keep {
            tokens.push(lowered);
        }
    }
    run.clear();
}

/// The ISO stopword lists, loaded once. `lookup` returns `None` for a language this
/// build did not compile in; an empty set then means "rank on every word", which is
/// better than dropping the summary.
fn zh_stopwords() -> &'static HashSet<&'static str> {
    static WORDS: OnceLock<HashSet<&'static str>> = OnceLock::new();
    WORDS.get_or_init(|| {
        stop_words::lookup("zh")
            .unwrap_or(&[])
            .iter()
            .copied()
            .collect()
    })
}

fn en_stopwords() -> &'static HashSet<&'static str> {
    static WORDS: OnceLock<HashSet<&'static str>> = OnceLock::new();
    WORDS.get_or_init(|| {
        stop_words::lookup("en")
            .unwrap_or(&[])
            .iter()
            .copied()
            .collect()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn segments_chinese_and_drops_function_words() {
        let tokens = tokenize("这是一个关于本地摘要算法的说明。");
        assert!(tokens.contains(&"摘要".to_string()), "{tokens:?}");
        assert!(tokens.contains(&"算法".to_string()), "{tokens:?}");
        assert!(!tokens.iter().any(|token| token == "这个"));
        assert!(tokens.iter().all(|token| token.chars().count() >= 2));
    }

    #[test]
    fn lowercases_english_and_drops_stopwords() {
        let tokens = tokenize("The TextRank algorithm needs No Model at all.");
        assert!(tokens.contains(&"textrank".to_string()), "{tokens:?}");
        assert!(tokens.contains(&"algorithm".to_string()), "{tokens:?}");
        assert!(!tokens.contains(&"the".to_string()));
        assert!(!tokens.contains(&"no".to_string()));
    }

    #[test]
    fn splits_mixed_sentences_without_gluing_the_two_scripts() {
        let tokens = tokenize("TextRank 是一种基于图的排序算法");
        assert!(tokens.contains(&"textrank".to_string()), "{tokens:?}");
        assert!(tokens.contains(&"排序".to_string()), "{tokens:?}");
    }

    #[test]
    fn punctuation_only_text_has_no_tokens() {
        assert!(tokenize("……！！！？？？").is_empty());
        assert!(tokenize("1234 5678").is_empty());
    }
}
