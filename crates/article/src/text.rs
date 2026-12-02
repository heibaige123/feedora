use std::borrow::Cow;
use std::collections::HashSet;

use ammonia::Builder;
use ego_tree::iter::Edge;
use scraper::{Html, Node};
use unicode_segmentation::UnicodeSegmentation;

const EXTRA_TAGS: &[&str] = &[
    "figure",
    "figcaption",
    "picture",
    "source",
    "del",
    "ins",
    "mark",
];

fn builder(tags: &'static [&'static str]) -> Builder<'static> {
    let mut builder = Builder::default();
    builder
        .add_tags(tags.iter().copied())
        .url_schemes(HashSet::from(["http", "https", "mailto"]))
        .link_rel(Some("noopener noreferrer"))
        // A fence often carries its language on a wrapper (`<div class="language-x">`
        // around a themed `<pre>`), and the filter below trims it to language tokens,
        // so a layout class such as `column` still never reaches the reader.
        .add_tag_attributes("code", ["class"])
        .add_tag_attributes("pre", ["class"])
        .add_tag_attributes("div", ["class"])
        .attribute_filter(|element, attribute, value| {
            if attribute == "class" && matches!(element, "code" | "pre" | "div") {
                return language_tokens(value).map(Cow::Owned);
            }
            Some(Cow::Borrowed(value))
        });
    builder
}

fn language_tokens(value: &str) -> Option<String> {
    let kept: Vec<&str> = value
        .split_whitespace()
        .filter(|token| {
            let lowered = token.to_ascii_lowercase();
            lowered == "hljs"
                || lowered.starts_with("language-")
                || lowered.starts_with("lang-")
                || lowered.starts_with("highlight-source-")
        })
        .collect();

    if kept.is_empty() {
        None
    } else {
        Some(kept.join(" "))
    }
}

pub fn sanitize_body(html: &str) -> String {
    builder(EXTRA_TAGS).clean(html).to_string()
}

pub fn to_plain_text(html: &str) -> String {
    let document = Html::parse_fragment(html);
    let mut out = String::with_capacity(html.len());
    let mut skipping = 0usize;

    for edge in document.tree.root().traverse() {
        match edge {
            Edge::Open(node) => match node.value() {
                Node::Text(text) => {
                    if skipping == 0 {
                        out.push_str(text);
                    }
                }
                Node::Element(element) => {
                    let name: &str = element.name();
                    if DROPPED_TAGS.contains(&name) {
                        skipping += 1;
                    } else if skipping == 0 && BLOCK_TAGS.contains(&name) {
                        out.push(' ');
                    }
                }
                _ => {}
            },
            Edge::Close(node) => {
                if is_dropped(node.value()) {
                    skipping = skipping.saturating_sub(1);
                }
            }
        }
    }

    feedora_shared::collapse_whitespace(&out)
}

fn is_dropped(node: &Node) -> bool {
    let Node::Element(element) = node else {
        return false;
    };
    let name: &str = element.name();
    DROPPED_TAGS.contains(&name)
}

const DROPPED_TAGS: &[&str] = &["script", "style", "noscript", "template", "iframe", "svg"];

const BLOCK_TAGS: &[&str] = &[
    "p",
    "div",
    "br",
    "li",
    "ul",
    "ol",
    "blockquote",
    "pre",
    "tr",
    "td",
    "th",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "figure",
    "figcaption",
    "section",
    "article",
];

pub fn word_count(text: &str) -> i32 {
    let mut cjk = 0i32;
    let mut latin_words = 0i32;
    let mut in_word = false;

    for grapheme in text.graphemes(true) {
        let Some(ch) = grapheme.chars().next() else {
            continue;
        };
        let is_cjk = matches!(ch as u32,
            0x3040..=0x30FF | 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xAC00..=0xD7AF | 0xF900..=0xFAFF);
        if is_cjk {
            cjk += 1;
            in_word = false;
        } else if ch.is_alphanumeric() {
            if !in_word {
                latin_words += 1;
                in_word = true;
            }
        } else {
            in_word = false;
        }
    }

    cjk + latin_words
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn removes_scripts_and_event_handlers() {
        let dirty = r#"<p onclick="steal()">hi</p><script>alert(1)</script>"#;
        let clean = sanitize_body(dirty);
        assert!(!clean.contains("script"), "{clean}");
        assert!(!clean.contains("onclick"), "{clean}");
        assert!(clean.contains("<p>hi</p>"), "{clean}");
    }

    #[test]
    fn blocks_dangerous_schemes() {
        for dirty in [
            r#"<a href="javascript:alert(1)">x</a>"#,
            r#"<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>"#,
            r#"<a href="vbscript:msgbox(1)">x</a>"#,
            r#"<img src="data:image/svg+xml;base64,PHN2Zz4=">"#,
        ] {
            let clean = sanitize_body(dirty);
            assert!(!clean.contains("javascript:"), "{clean}");
            assert!(!clean.contains("vbscript:"), "{clean}");
            assert!(!clean.contains("data:"), "{clean}");
        }
    }

    #[test]
    fn keeps_http_links_and_adds_rel() {
        let clean = sanitize_body(r#"<a href="https://example.com">x</a>"#);
        assert!(clean.contains("https://example.com"));
        assert!(clean.contains("noopener"));
    }

    #[test]
    fn keeps_only_language_tokens_on_code() {
        let clean = sanitize_body(
            r#"<pre><code class="hljs language-rust evil-layout">fn main() {}</code></pre>"#,
        );
        assert!(clean.contains("language-rust"), "{clean}");
        assert!(clean.contains("hljs"), "{clean}");
        assert!(!clean.contains("evil-layout"), "{clean}");
    }

    #[test]
    fn keeps_the_fence_language_on_a_wrapper() {
        let clean = sanitize_body(
            r#"<div class="language-mermaid vp-adaptive-theme"><pre class="shiki"><code>x</code></pre></div>"#,
        );
        assert!(clean.contains("class=\"language-mermaid\""), "{clean}");
        assert!(!clean.contains("vp-adaptive-theme"), "{clean}");
        assert!(!clean.contains("shiki"), "{clean}");
    }

    #[test]
    fn strips_class_from_everything_else() {
        let clean = sanitize_body(r#"<div class="column"><p class="title">x</p></div>"#);
        assert!(!clean.contains("class="), "{clean}");
    }

    #[test]
    fn drops_embedded_frames_and_forms() {
        let clean = sanitize_body(
            r#"<iframe src="https://evil.example"></iframe><form action="/x"><input></form>"#,
        );
        assert!(!clean.contains("iframe"), "{clean}");
        assert!(!clean.contains("form"), "{clean}");
    }

    #[test]
    fn plain_text_strips_tags_and_decodes_entities() {
        assert_eq!(to_plain_text("<p>a &amp; b</p><p>c</p>"), "a & b c");
    }

    #[test]
    fn word_count_handles_cjk_and_latin() {
        assert_eq!(word_count("こんにちは"), 5);
        assert_eq!(word_count("hello world"), 2);
        assert_eq!(word_count("こんにちは hello world"), 7);
        assert_eq!(word_count("   "), 0);
    }

    #[test]
    fn word_count_does_not_split_on_combining_marks() {
        assert_eq!(word_count("e\u{301}a"), 1);
    }

    #[test]
    fn plain_text_drops_script_and_style_content() {
        let html = r#"<p>Body</p><script>alert("x")</script><style>.a{}</style>"#;
        assert_eq!(to_plain_text(html), "Body");
    }

    #[test]
    fn plain_text_ignores_comments_and_entities_in_text() {
        assert_eq!(to_plain_text("a<!-- <p>b</p> -->c"), "ac");
        assert_eq!(to_plain_text("&amp;lt;"), "&lt;");
        assert_eq!(to_plain_text("<p>hello&#8217;world</p>"), "hello’world");
    }

    #[test]
    fn plain_text_keeps_block_boundaries() {
        assert_eq!(
            to_plain_text("<h2>Title</h2><p>Paragraph one</p><p>Paragraph two</p>"),
            "Title Paragraph one Paragraph two"
        );
        assert_eq!(to_plain_text("a<br>b"), "a b");
    }
}
