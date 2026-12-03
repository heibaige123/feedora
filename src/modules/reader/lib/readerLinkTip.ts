import { isElement } from '@/shared/lib/crossRealm';

const GAP = 6;
const EDGE = 8;

function hrefOf(link: Element): string | null {
  const raw = link.getAttribute('href');
  if (!raw || raw.startsWith('#')) return null;
  try {
    const url = new URL(raw, link.ownerDocument.baseURI);
    return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:'
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function createTip(): HTMLDivElement {
  const tip = document.createElement('div');
  tip.className = 'link-tip';
  tip.setAttribute('aria-hidden', 'true');
  tip.hidden = true;
  document.body.appendChild(tip);
  return tip;
}

function place(tip: HTMLDivElement, link: Element, frame: HTMLIFrameElement): void {
  const frameRect = frame.getBoundingClientRect();
  const rect = link.getBoundingClientRect();
  const height = tip.offsetHeight;
  const maxLeft = Math.max(EDGE, window.innerWidth - tip.offsetWidth - EDGE);
  const left = Math.min(Math.max(frameRect.left + rect.left, EDGE), maxLeft);
  const below = frameRect.top + rect.bottom + GAP;
  const above = frameRect.top + rect.top - height - GAP;
  const fitsBelow = below + height <= window.innerHeight - EDGE;
  const top = fitsBelow || above < EDGE ? below : above;
  tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

export function attachLinkTip(frame: HTMLIFrameElement): () => void {
  const tip = createTip();
  let bound: Document | null = null;
  let current: Element | null = null;

  const hide = (): void => {
    current = null;
    tip.hidden = true;
  };

  const show = (link: Element): void => {
    const href = hrefOf(link);
    if (!href) {
      hide();
      return;
    }
    current = link;
    tip.textContent = href;
    tip.hidden = false;
    place(tip, link, frame);
  };

  const onOver = (event: Event): void => {
    if (!isElement(event.target)) return;
    const link = event.target.closest('a[href]');
    if (link) {
      if (link !== current) show(link);
      return;
    }
    hide();
  };

  const onFocusIn = (event: Event): void => {
    if (!isElement(event.target)) return;
    const link = event.target.closest('a[href]');
    if (link) show(link);
  };

  const unbind = (): void => {
    if (!bound) return;
    bound.removeEventListener('mouseover', onOver);
    bound.removeEventListener('focusin', onFocusIn);
    bound.removeEventListener('focusout', hide);
    bound.removeEventListener('scroll', hide, true);
    // `documentElement` is typed non-null, but a just-committed document can be
    // between its document and its `<html>`: query for it to get an honest type.
    bound.querySelector('html')?.removeEventListener('mouseleave', hide);
    bound = null;
  };

  const bind = (): void => {
    const doc = frame.contentDocument;
    // A swapped blob commits an empty document first: it exists for a frame or
    // two before the parser creates its `<html>`.
    const root = doc?.querySelector('html');
    if (!doc || !root || doc === bound) return;
    unbind();
    doc.addEventListener('mouseover', onOver);
    doc.addEventListener('focusin', onFocusIn);
    doc.addEventListener('focusout', hide);
    doc.addEventListener('scroll', hide, true);
    root.addEventListener('mouseleave', hide);
    bound = doc;
  };

  const onWindowChange = (): void => hide();

  frame.addEventListener('load', bind);
  window.addEventListener('resize', onWindowChange);
  window.addEventListener('blur', onWindowChange);
  bind();

  return () => {
    frame.removeEventListener('load', bind);
    window.removeEventListener('resize', onWindowChange);
    window.removeEventListener('blur', onWindowChange);
    unbind();
    tip.remove();
  };
}
