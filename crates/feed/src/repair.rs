//! Workaround for feeds that carry present-but-empty text elements.
//!
//! feed-rs 3.1.0 turns an empty `<itunes:summary>` or an empty Atom
//! `<content type="html">` into a fatal `MissingContent` error and throws away the
//! whole document, even though the element is legal and every other entry is
//! fine. Real feeds do this: V2EX writes an empty Atom `<content>`, Fireside
//! writes an empty `<itunes:summary>`. When parsing fails we delete those
//! elements — an element with no text carries no information — and parse again.
//!
//! The scan understands CDATA, comments and processing instructions so markup
//! quoted inside a body never looks like a real tag.

/// Tag names the parser rejects when they hold no text. Prefixes matter: the
/// iTunes elements keep theirs, and `content:encoded` is not `content`.
const DROPPABLE: [&[u8]; 8] = [
    b"title",
    b"subtitle",
    b"summary",
    b"rights",
    b"content",
    b"itunes:title",
    b"itunes:summary",
    b"itunes:subtitle",
];

/// Returns the body without its empty text elements, or `None` when there was
/// nothing to drop (so the caller keeps its original error).
pub fn strip_empty_text_elements(body: &[u8]) -> Option<Vec<u8>> {
    let spans = empty_element_spans(body);
    if spans.is_empty() {
        return None;
    }

    let mut out = Vec::with_capacity(body.len());
    let mut cursor = 0;
    for (start, end) in spans {
        out.extend_from_slice(&body[cursor..start]);
        cursor = end;
    }
    out.extend_from_slice(&body[cursor..]);
    Some(out)
}

struct OpenTag<'a> {
    name: &'a [u8],
    end: usize,
    self_closing: bool,
}

fn empty_element_spans(body: &[u8]) -> Vec<(usize, usize)> {
    let mut spans = Vec::new();
    let mut pos = 0;
    while let Some(start) = next_open_tag(body, pos) {
        let Some(tag) = read_open_tag(body, start) else {
            pos = start + 1;
            continue;
        };
        if tag.self_closing || !is_droppable(tag.name) {
            pos = tag.end;
            continue;
        }
        match find_close(body, tag.end, tag.name) {
            Some((inner_end, element_end)) if is_blank(&body[tag.end..inner_end]) => {
                spans.push((start, element_end));
                pos = element_end;
            }
            Some((inner_end, _)) => pos = inner_end,
            None => pos = tag.end,
        }
    }
    spans
}

fn is_droppable(name: &[u8]) -> bool {
    DROPPABLE.contains(&name)
}

/// Index of the next opening tag, skipping everything that only looks like one.
fn next_open_tag(body: &[u8], from: usize) -> Option<usize> {
    let mut pos = from;
    loop {
        let start = pos + body.get(pos..)?.iter().position(|byte| *byte == b'<')?;
        let rest = &body[start..];
        if rest.starts_with(b"<![CDATA[") {
            pos = skip_past(body, start + 9, b"]]>");
        } else if rest.starts_with(b"<!--") {
            pos = skip_past(body, start + 4, b"-->");
        } else if rest.starts_with(b"<?") {
            pos = skip_past(body, start + 2, b"?>");
        } else if rest.starts_with(b"<!") || rest.starts_with(b"</") {
            pos = skip_past(body, start + 2, b">");
        } else {
            return Some(start);
        }
        if pos >= body.len() {
            return None;
        }
    }
}

fn read_open_tag(body: &[u8], start: usize) -> Option<OpenTag<'_>> {
    let gt = start
        + body
            .get(start + 1..)?
            .iter()
            .position(|byte| *byte == b'>')?
        + 1;
    let inner = &body[start + 1..gt];
    let name_end = inner
        .iter()
        .position(|byte| byte.is_ascii_whitespace() || *byte == b'/')
        .unwrap_or(inner.len());
    let name = &inner[..name_end];
    if name.is_empty() {
        return None;
    }
    Some(OpenTag {
        name,
        end: gt + 1,
        self_closing: inner.last() == Some(&b'/'),
    })
}

/// Finds `</name>`, skipping CDATA so a quoted closing tag is not mistaken for
/// the real one. Returns (start of the closing tag, index after it).
fn find_close(body: &[u8], from: usize, name: &[u8]) -> Option<(usize, usize)> {
    let mut needle = Vec::with_capacity(name.len() + 3);
    needle.extend_from_slice(b"</");
    needle.extend_from_slice(name);
    needle.push(b'>');

    let mut pos = from;
    while pos < body.len() {
        let start = pos + body[pos..].iter().position(|byte| *byte == b'<')?;
        if body[start..].starts_with(b"<![CDATA[") {
            pos = skip_past(body, start + 9, b"]]>");
            continue;
        }
        if body[start..].starts_with(&needle) {
            return Some((start, start + needle.len()));
        }
        pos = start + 1;
    }
    None
}

/// True when the slice holds only whitespace and empty CDATA sections.
fn is_blank(inner: &[u8]) -> bool {
    let mut pos = 0;
    while pos < inner.len() {
        if inner[pos..].starts_with(b"<![CDATA[") {
            let end = find_from(inner, pos + 9, b"]]>").unwrap_or(inner.len());
            if !inner[pos + 9..end].iter().all(u8::is_ascii_whitespace) {
                return false;
            }
            pos = (end + 3).min(inner.len());
            continue;
        }
        let byte = inner[pos];
        if byte == b'<' || !byte.is_ascii_whitespace() {
            return false;
        }
        pos += 1;
    }
    true
}

fn find_from(body: &[u8], from: usize, needle: &[u8]) -> Option<usize> {
    let mut pos = from;
    while pos + needle.len() <= body.len() {
        if body[pos..].starts_with(needle) {
            return Some(pos);
        }
        pos += 1;
    }
    None
}

fn skip_past(body: &[u8], from: usize, terminator: &[u8]) -> usize {
    find_from(body, from, terminator).map_or(body.len(), |index| index + terminator.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    const V2EX: &str = "<feed><entry><title>a</title>\
        <content type=\"html\" xml:lang=\"en\"><![CDATA[ \n\t ]]></content>\
        <summary>keep</summary></entry></feed>";

    const FIRESIDE: &str = "<rss><channel><item><title>ep</title>\
        <itunes:summary>\n  <![CDATA[]]>\n</itunes:summary>\
        <description><![CDATA[<title></title>]]></description></item></channel></rss>";

    #[test]
    fn drops_empty_atom_content() {
        let repaired = strip_empty_text_elements(V2EX.as_bytes()).expect("something to drop");
        let text = String::from_utf8(repaired).expect("utf-8");
        assert!(!text.contains("<content"), "{text}");
        assert!(text.contains("<summary>keep</summary>"), "{text}");
    }

    #[test]
    fn drops_empty_itunes_summary_but_not_quoted_markup() {
        let repaired = strip_empty_text_elements(FIRESIDE.as_bytes()).expect("something to drop");
        let text = String::from_utf8(repaired).expect("utf-8");
        assert!(!text.contains("itunes:summary"), "{text}");
        assert!(
            text.contains("<description><![CDATA[<title></title>]]></description>"),
            "markup inside CDATA must survive: {text}"
        );
    }

    #[test]
    fn leaves_ordinary_documents_alone() {
        let body = b"<rss><channel><title>t</title><item><title>x</title></item></channel></rss>";
        assert!(strip_empty_text_elements(body).is_none());
        let empty_self_closed = b"<feed><content type=\"html\"/><title>t</title></feed>";
        assert!(strip_empty_text_elements(empty_self_closed).is_none());
        let encoded = b"<rss><item><content:encoded><![CDATA[]]></content:encoded></item></rss>";
        assert!(
            strip_empty_text_elements(encoded).is_none(),
            "prefix matters"
        );
    }

    #[test]
    fn keeps_elements_that_only_look_empty() {
        for body in [
            "<content type=\"html\"><b>bold</b></content>",
            "<content type=\"html\">text</content>",
            "<content type=\"html\">&#32;</content>",
            "<content type=\"html\"><![CDATA[x]]></content>",
        ] {
            assert!(
                strip_empty_text_elements(body.as_bytes()).is_none(),
                "{body}"
            );
        }
    }

    #[test]
    fn tolerates_truncated_documents() {
        for body in ["<feed><content type=\"html\">", "<feed><content", "<"] {
            let _ = strip_empty_text_elements(body.as_bytes());
        }
    }
}
