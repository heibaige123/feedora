//! Workaround for feeds that carry present-but-empty text elements.
//!
//! feed-rs 3.1.0 turns an empty `<itunes:summary>` or an empty Atom
//! `<content type="html">` into a fatal `MissingContent` error and throws away the
//! whole document, even though the element is legal and every other entry is
//! fine. Real feeds do this: V2EX writes an empty Atom `<content>`, Fireside
//! writes an empty `<itunes:summary>`. When parsing fails we delete those
//! elements — an element with no text carries no information — and parse again.
//!
//! The document is read with `quick-xml` rather than scanned by hand: CDATA,
//! comments and processing instructions are the library's problem, and the events
//! are written back verbatim, so a body that merely quotes a tag is left alone.

use quick_xml::Writer;
use quick_xml::events::Event;
use quick_xml::reader::Reader;

/// Tag names the parser rejects when they hold no text. Prefixes matter: the
/// iTunes elements keep theirs, and `content:encoded` is not `content`.
const DROPPABLE: [&str; 8] = [
    "title",
    "subtitle",
    "summary",
    "rights",
    "content",
    "itunes:title",
    "itunes:summary",
    "itunes:subtitle",
];

/// Returns the body without its empty text elements, or `None` when there was
/// nothing to drop (so the caller keeps its original error).
pub fn strip_empty_text_elements(body: &[u8]) -> Option<Vec<u8>> {
    let events = read_events(body)?;
    let spans = empty_element_spans(&events);
    if spans.is_empty() {
        return None;
    }

    let mut writer = Writer::new(Vec::with_capacity(body.len()));
    let mut next_span = 0usize;
    for (index, event) in events.iter().enumerate() {
        while spans.get(next_span).is_some_and(|(_, end)| index > *end) {
            next_span += 1;
        }
        if spans
            .get(next_span)
            .is_some_and(|(start, end)| (*start..=*end).contains(&index))
        {
            continue;
        }
        writer.write_event(event.clone()).ok()?;
    }
    Some(writer.into_inner())
}

/// The whole document as owned events. A document the reader cannot follow is
/// left to the parser that produced the original error.
fn read_events(body: &[u8]) -> Option<Vec<Event<'static>>> {
    let mut reader = Reader::from_reader(body);
    let config = reader.config_mut();
    // A feed is not a well-formedness exam: a dangling `&` or a mismatched end tag
    // is exactly the kind of thing the repair pass exists for.
    config.allow_dangling_amp = true;
    config.check_end_names = false;

    let mut buffer = Vec::new();
    let mut events = Vec::new();
    loop {
        match reader.read_event_into(&mut buffer) {
            Ok(Event::Eof) => return Some(events),
            Ok(event) => events.push(event.into_owned()),
            Err(error) => {
                tracing::debug!(%error, "could not re-read the feed for the repair pass");
                return None;
            }
        }
    }
}

struct Open {
    name: String,
    start: usize,
    has_content: bool,
}

/// Index ranges (`start..=end`) of droppable elements that turned out blank. A
/// blank element holds whitespace text and empty CDATA only: a child element, an
/// entity or a comment is content, and dropping it would change the document.
fn empty_element_spans(events: &[Event<'_>]) -> Vec<(usize, usize)> {
    let mut spans = Vec::new();
    let mut open: Vec<Open> = Vec::new();

    for (index, event) in events.iter().enumerate() {
        match event {
            Event::Start(start) => {
                mark_parent(&mut open);
                open.push(Open {
                    name: start.name().as_ref().to_owned(),
                    start: index,
                    has_content: false,
                });
            }
            Event::Empty(empty) => {
                mark_parent(&mut open);
                let _ = empty;
            }
            Event::End(end) => {
                let Some(element) = open.pop() else {
                    continue;
                };
                if element.name != end.name().as_ref() {
                    // Only possible with `check_end_names` off; keep both sides.
                    open.push(Open {
                        has_content: true,
                        ..element
                    });
                    continue;
                }
                if !element.has_content && is_droppable(&element.name) {
                    spans.push((element.start, index));
                }
            }
            Event::Text(text) => {
                if !text.trim().is_empty() {
                    mark_parent(&mut open);
                }
            }
            Event::CData(cdata) => {
                if !cdata.trim().is_empty() {
                    mark_parent(&mut open);
                }
            }
            _ => mark_parent(&mut open),
        }
    }
    spans
}

fn mark_parent(open: &mut [Open]) {
    if let Some(element) = open.last_mut() {
        element.has_content = true;
    }
}

fn is_droppable(name: &str) -> bool {
    DROPPABLE.contains(&name)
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
