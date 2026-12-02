export interface ReaderSection {
  text: string;
  level: number;
}

const MAX_LABEL = 160;

const HEADING_SELECTOR = '.body h1, .body h2, .body h3, .body h4, .body h5, .body h6';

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

export function activeSectionIndex(
  tops: readonly number[],
  scrollTop: number,
  offset = 64,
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
