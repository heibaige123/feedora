use unicode_segmentation::UnicodeSegmentation;

pub fn collapse_whitespace(input: &str) -> String {
    input.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn excerpt(input: &str, max_graphemes: usize) -> String {
    let flattened = collapse_whitespace(input);
    if flattened.graphemes(true).count() <= max_graphemes {
        return flattened;
    }
    let mut out: String = flattened.graphemes(true).take(max_graphemes).collect();
    out.push('…');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn collapses_all_kinds_of_whitespace() {
        assert_eq!(collapse_whitespace("a \n\t b\u{3000}c  "), "a b c");
        assert_eq!(collapse_whitespace("   "), "");
    }

    #[test]
    fn excerpt_truncates_by_chars() {
        assert_eq!(excerpt("abcde", 3), "abc…");
        assert_eq!(excerpt("abc", 10), "abc");
        assert_eq!(excerpt("a\n\nb", 10), "a b");
        assert_eq!(excerpt("abc", 0), "…");
    }

    #[test]
    fn excerpt_keeps_grapheme_clusters_whole() {
        assert_eq!(excerpt("e\u{301}e\u{301}", 1), "e\u{301}…");
        assert_eq!(
            excerpt("👨\u{200d}👩\u{200d}👧\u{200d}👦x", 1),
            "👨\u{200d}👩\u{200d}👧\u{200d}👦…"
        );
    }
}
