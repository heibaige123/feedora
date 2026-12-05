import { openArticleLink } from '@/shared/lib/open';
import { isElement } from '@/shared/lib/crossRealm';

/// A click on a link in the article body.
///
/// The body lives in a sandboxed iframe whose document is a blob: the sandbox has no
/// `allow-top-navigation`, and WKWebView never reports that subframe navigation to the
/// window's `on_navigation` hook (`docs/TRAPS.md`), so the click went nowhere at all.
/// The host is the only side that can act on it, and it is also the side that already
/// owns every other gesture in the body (copy, zoom, keys, the address tip).
///
/// `#fragment` links are left to the document: jumping inside the article is what the
/// reader wants, and it needs no permission the frame does not already have.
function onClick(event: Event): void {
  if (!isElement(event.target)) return;
  const link = event.target.closest('a[href]');
  if (!link) return;
  const raw = link.getAttribute('href');
  if (!raw || raw.startsWith('#')) return;

  let url: URL;
  try {
    url = new URL(raw, link.ownerDocument.baseURI);
  } catch {
    return;
  }
  if (!url.protocol.startsWith('http') && url.protocol !== 'mailto:') return;

  // Before the opener call, not after: the frame must not navigate even when the
  // system browser cannot be reached.
  event.preventDefault();
  void openArticleLink(url.href);
}

export function attachLinkOpen(frame: HTMLIFrameElement): () => void {
  let bound: Document | null = null;

  const bind = (): void => {
    const doc = frame.contentDocument;
    // A swapped blob commits an empty document first: it exists for a frame or two
    // before the parser creates its `<html>`.
    if (!doc || doc === bound || !doc.querySelector('html')) return;
    bound?.removeEventListener('click', onClick, true);
    doc.addEventListener('click', onClick, true);
    bound = doc;
  };

  frame.addEventListener('load', bind);
  bind();

  return () => {
    frame.removeEventListener('load', bind);
    bound?.removeEventListener('click', onClick, true);
    bound = null;
  };
}
