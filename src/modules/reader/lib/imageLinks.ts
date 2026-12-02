// Feeds routinely wrap a picture in a link of its own (logos, a shared photo).
// That anchor is dead weight here: a click on any body image opens the zoom
// overlay, so the link can never be followed — it only leaves a hover tip and
// the external-link marker standing next to the picture.

const MAX_HTML_CHECK = 400_000;
const HAS_ANCHOR = /<a[\s>]/i;
const HAS_IMAGE = /<img[\s>]/i;

export function stripImageLinks(html: string): string {
  if (html.length > MAX_HTML_CHECK || !HAS_ANCHOR.test(html) || !HAS_IMAGE.test(html)) {
    return html;
  }

  const doc = new DOMParser().parseFromString(`<div id="__body">${html}</div>`, 'text/html');
  const root = doc.getElementById('__body');
  if (!root) return html;

  let stripped = false;
  for (const anchor of Array.from(root.querySelectorAll('a[href]'))) {
    // A caption or any other text means the link says something of its own, so
    // it stays a link; only the purely graphical wrapper goes away.
    if (anchor.textContent.trim() || !anchor.querySelector('img')) continue;
    const parent = anchor.parentNode;
    if (!parent) continue;
    while (anchor.firstChild) parent.insertBefore(anchor.firstChild, anchor);
    anchor.remove();
    stripped = true;
  }

  return stripped ? root.innerHTML : html;
}
