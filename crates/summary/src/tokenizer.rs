//! Tokenization: jieba for CJK runs, `unicode-segmentation` for the rest.
//!
//! One sentence can mix both ("TextRank 是一种图排序算法"), so the text is walked
//! once and each run goes to the tokenizer that owns it.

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
        if word.chars().count() >= 2 && !ZH_STOPWORDS.contains(&word) {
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
            && !EN_STOPWORDS.contains(&lowered.as_str());
        if keep {
            tokens.push(lowered);
        }
    }
    run.clear();
}

const ZH_STOPWORDS: &[&str] = &[
    "一个", "一些", "一种", "一样", "一切", "以及", "他们", "你们", "我们", "但是", "然而", "因为",
    "所以", "因此", "此外", "其中", "关于", "根据", "由于", "对于", "作为", "如果", "虽然", "已经",
    "可以", "能够", "进行", "通过", "并且", "还是", "就是", "不是", "这样", "那样", "什么", "怎么",
    "如何", "许多", "很多", "可能", "需要", "应该", "自己", "大家", "现在", "目前", "时候", "方面",
    "情况", "然后", "还有", "只是", "这些", "那些", "这个", "那个", "没有", "不会", "不能", "这里",
    "那里", "同时", "而且", "或者", "不仅", "而是", "只是", "非常", "十分", "更加", "一直", "已经",
    "正在", "将要", "曾经", "往往", "通常", "其实", "主要", "比如", "例如", "等等", "总之", "首先",
    "其次", "最后", "此外", "当然", "确实", "显然", "因此", "从而", "进而", "以及", "以上", "以下",
];

const EN_STOPWORDS: &[&str] = &[
    "about",
    "above",
    "after",
    "again",
    "against",
    "all",
    "also",
    "am",
    "an",
    "and",
    "any",
    "are",
    "aren",
    "as",
    "at",
    "be",
    "because",
    "been",
    "before",
    "being",
    "below",
    "between",
    "both",
    "but",
    "by",
    "can",
    "cannot",
    "could",
    "did",
    "do",
    "does",
    "doing",
    "don",
    "down",
    "during",
    "each",
    "few",
    "for",
    "from",
    "further",
    "had",
    "has",
    "have",
    "having",
    "he",
    "her",
    "here",
    "hers",
    "herself",
    "him",
    "himself",
    "his",
    "how",
    "however",
    "i",
    "if",
    "in",
    "into",
    "is",
    "it",
    "its",
    "itself",
    "just",
    "let",
    "me",
    "might",
    "more",
    "most",
    "must",
    "my",
    "myself",
    "no",
    "nor",
    "not",
    "now",
    "of",
    "off",
    "on",
    "once",
    "only",
    "or",
    "other",
    "ought",
    "our",
    "ours",
    "ourselves",
    "out",
    "over",
    "own",
    "same",
    "shall",
    "she",
    "should",
    "so",
    "some",
    "such",
    "than",
    "that",
    "the",
    "their",
    "theirs",
    "them",
    "themselves",
    "then",
    "there",
    "these",
    "they",
    "this",
    "those",
    "through",
    "to",
    "too",
    "under",
    "until",
    "up",
    "very",
    "was",
    "we",
    "were",
    "what",
    "when",
    "where",
    "which",
    "while",
    "who",
    "whom",
    "why",
    "will",
    "with",
    "would",
    "you",
    "your",
    "yours",
    "yourself",
    "yourselves",
    "also",
    "even",
    "still",
    "yet",
];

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
