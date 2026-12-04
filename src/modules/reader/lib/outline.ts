export interface ReaderSection {
  text: string;
  level: number;
}

const MAX_LABEL = 160;

const HEADING_SELECTOR = '.body h1, .body h2, .body h3, .body h4, .body h5, .body h6';

const READING_LINE_MIN = 64;
const READING_LINE_MAX = 360;
// The rail marks the section the reader is *looking at*, not the last heading that
// crossed the top edge: at 64px the highlight only moved once a heading had already
// been read through, which reads as a dead rail.
const READING_LINE_RATIO = 0.4;

export function readingLine(clientHeight: number): number {
  if (!Number.isFinite(clientHeight) || clientHeight <= 0) return READING_LINE_MIN;
  return Math.min(
    READING_LINE_MAX,
    Math.max(READING_LINE_MIN, Math.round(clientHeight * READING_LINE_RATIO)),
  );
}

export function progressRatio(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
): number {
  const range = scrollHeight - clientHeight;
  if (!Number.isFinite(range) || range <= 0) return 1;
  if (!Number.isFinite(scrollTop)) return 0;
  return Math.min(1, Math.max(0, scrollTop / range));
}

/**
 * The inverse of `progressRatio`, for putting the reader back where they stopped.
 * A ratio of 0 or a document that does not scroll yet both mean "the top": nothing
 * to restore is not an error, and a body that is still one screen tall has no place
 * to scroll to.
 */
export function scrollTopFor(ratio: number, scrollHeight: number, clientHeight: number): number {
  const range = scrollHeight - clientHeight;
  if (!Number.isFinite(range) || range <= 0) return 0;
  if (!Number.isFinite(ratio) || ratio <= 0) return 0;
  return Math.min(range, Math.max(0, ratio * range));
}

export interface ScrollBox {
  element: Element;
  top: number;
  scrollHeight: number;
  clientHeight: number;
}

// The reading document scrolls on `html`, but a document that hands the scrolling
// to `body` makes `scrollingElement.scrollTop` read a frozen 0. Whichever box
// actually overflows owns the position.
const overflowOf = (element: Element): number => element.scrollHeight - element.clientHeight;

export function scrollingElementOf(scrolling: Element, body: Element | null): Element {
  if (!body) return scrolling;
  return overflowOf(body) > overflowOf(scrolling) ? body : scrolling;
}

export function scrollBoxOf(doc: Document): ScrollBox {
  const scrolling = doc.scrollingElement ?? doc.documentElement;
  const element = scrollingElementOf(scrolling, doc.body);
  return {
    element,
    top: element.scrollTop,
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
  };
}

interface ScrollMark {
  height: number;
  offset: number;
}

export function scrollMarkOf(box: ScrollBox, minHeight = 32): ScrollMark {
  const range = box.scrollHeight - box.clientHeight;
  if (range <= 0) return { height: 0, offset: 0 };
  const height = Math.max(
    minHeight,
    Math.round((box.clientHeight * box.clientHeight) / box.scrollHeight),
  );
  const offset = Math.round((box.top / range) * (box.clientHeight - height));
  return { height, offset };
}

export function activeSectionIndex(
  tops: readonly number[],
  scrollTop: number,
  offset = READING_LINE_MIN,
): number {
  let active = -1;
  for (let index = 0; index < tops.length; index += 1) {
    const top = tops[index];
    if (top === undefined || top > scrollTop + offset) break;
    active = index;
  }
  return active;
}

export function collectSections(doc: Document): HTMLElement[] {
  return Array.from(doc.querySelectorAll<HTMLElement>(HEADING_SELECTOR)).filter(
    (heading) => heading.textContent.trim().length > 0,
  );
}

export function describeSection(heading: HTMLElement): ReaderSection {
  const level = Number.parseInt(heading.tagName.slice(1), 10);
  const text = heading.textContent.trim().replace(/\s+/g, ' ').slice(0, MAX_LABEL);

  return { text, level: Number.isFinite(level) ? level : 2 };
}

export function sectionTop(heading: HTMLElement, scrollTop: number): number {
  return heading.getBoundingClientRect().top + scrollTop;
}

export function sameSections(a: readonly ReaderSection[], b: readonly ReaderSection[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((section, index) => {
    const other = b[index];
    return section.text === other?.text && section.level === other.level;
  });
}
