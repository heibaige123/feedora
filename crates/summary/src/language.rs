//! Character-ratio language detection.
//!
//! The app targets Chinese and English, and both tokenizers can share one
//! sentence, so a full language identifier would be a dependency that buys
//! nothing: three character classes settle every case the summarizer cares about.

/// The language a summary was built from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Language {
    /// Mostly CJK ideographs, kana or hangul.
    Zh,
    /// Mostly Latin letters.
    En,
    /// Enough of both that no single tokenizer owns the text.
    Mixed,
}

impl Language {
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Zh => "zh",
            Self::En => "en",
            Self::Mixed => "mixed",
        }
    }

    /// Classifies a body of text. Empty text reads as English, the app's
    /// interface default, so the result never has to be an `Option`.
    #[must_use]
    pub fn detect(text: &str) -> Self {
        let (cjk, latin) = counts(text);
        if cjk == 0 {
            return Self::En;
        }
        if latin == 0 {
            return Self::Zh;
        }
        let cjk_share = cjk as f64 / (cjk + latin) as f64;
        if cjk_share > 0.85 {
            Self::Zh
        } else if cjk_share < 0.2 {
            Self::En
        } else {
            Self::Mixed
        }
    }
}

/// Returns (CJK-ish characters, Latin letters). Digits, punctuation and emoji
/// count as neither, so a page of code does not skew the ratio.
fn counts(text: &str) -> (usize, usize) {
    let mut cjk = 0;
    let mut latin = 0;
    for ch in text.chars() {
        if is_cjk(ch) {
            cjk += 1;
        } else if ch.is_ascii_alphabetic() || (ch.is_alphabetic() && !is_cjk(ch)) {
            latin += 1;
        }
    }
    (cjk, latin)
}

/// Ideographs, kana and hangul: everything a Chinese or Japanese tokenizer should
/// look at as one word stream.
#[must_use]
pub fn is_cjk(ch: char) -> bool {
    matches!(ch as u32,
        0x3040..=0x30FF     // hiragana, katakana
        | 0x3400..=0x4DBF   // CJK extension A
        | 0x4E00..=0x9FFF   // CJK unified ideographs
        | 0xF900..=0xFAFF   // compatibility ideographs
        | 0xAC00..=0xD7AF   // hangul syllables
        | 0x20000..=0x2FA1F // extensions B–F
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_chinese_english_and_mixed() {
        assert_eq!(
            Language::detect("这是一篇关于本地摘要算法的中文文章。"),
            Language::Zh
        );
        assert_eq!(
            Language::detect("This is a plain English article about extractive summaries."),
            Language::En
        );
        assert_eq!(
            Language::detect("TextRank 是一种基于图的排序算法，用于抽取式摘要。"),
            Language::Mixed
        );
    }

    #[test]
    fn empty_and_symbol_only_text_reads_as_english() {
        assert_eq!(Language::detect(""), Language::En);
        assert_eq!(Language::detect("!!! ... ???"), Language::En);
    }

    #[test]
    fn digits_do_not_count_as_letters() {
        assert_eq!(Language::detect("2026 12 01 42"), Language::En);
    }
}
