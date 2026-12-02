use dom_smoothie::{Config, Readability};
use feedora_shared::{AppError, AppResult};

pub fn extract_readable(html: &str, url: &str) -> AppResult<String> {
    // Readability strips every `class` by default, which also erases the fence
    // language (`<code class="language-mermaid">`): the reader then cannot tell a
    // diagram from prose. Classes survive here and are narrowed by `sanitize_body`,
    // which is the actual allowlist.
    let config = Config {
        keep_classes: true,
        ..Config::default()
    };
    let mut readability = Readability::new(html, Some(url), Some(config))
        .map_err(|source| AppError::parse("Could not parse this page").with_source(source))?;

    let article = readability.parse().map_err(|source| {
        AppError::parse("No article text could be extracted from this page").with_source(source)
    })?;

    let content = article.content.to_string();
    tracing::debug!(%url, bytes = content.len(), "extracted article body");
    if content.trim().is_empty() {
        return Err(AppError::parse(
            "No article text could be extracted from this page",
        ));
    }
    Ok(content)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_article_body_from_simple_page() {
        let html = r#"<html><head><title>Title</title></head><body>
            <nav>Nav</nav>
            <article><h1>Title</h1>
              <p>First paragraph, long enough to be recognized as the article body. It also pads the word count past the threshold.</p>
              <p>Second paragraph, also long enough to pass the readability check; otherwise it would be treated as noise.</p>
            </article>
            <footer>Footer</footer></body></html>"#;
        let extracted =
            extract_readable(html, "https://example.com/post").expect("should extract the body");
        assert!(extracted.contains("First paragraph"), "{extracted}");
        assert!(!extracted.contains("Footer"), "{extracted}");
    }

    #[test]
    fn keeps_code_fence_language() {
        let filler = "A paragraph long enough for readability to keep it. ".repeat(8);
        let html = format!(
            r#"<html><body><article><p>{filler}</p>
            <pre><code class="language-mermaid">flowchart LR
  A --> B
</code></pre><p>{filler}</p></article></body></html>"#
        );
        let extracted = extract_readable(&html, "https://example.com/post").expect("extract");
        assert!(extracted.contains("language-mermaid"), "{extracted}");
    }

    #[test]
    fn empty_page_fails_with_parse_error() {
        let error = extract_readable("<html><body></body></html>", "https://example.com")
            .expect_err("empty page should not succeed");
        assert_eq!(error.code, feedora_shared::AppErrorCode::Parse);
    }
}
