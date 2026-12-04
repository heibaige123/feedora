// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest';

import {
  activeSectionIndex,
  collectSections,
  describeSection,
  progressRatio,
  readingLine,
  scrollTopFor,
  sameSections,
  scrollMarkOf,
  scrollingElementOf,
  sectionTop,
} from '@/modules/reader/lib/outline';
import type { ScrollBox } from '@/modules/reader/lib/outline';

function makeDoc(html: string): Document {
  const doc = document.implementation.createHTMLDocument('outline');
  doc.body.innerHTML = html;
  return doc;
}

describe('progressRatio', () => {
  it('maps the scroll range to 0..1', () => {
    expect(progressRatio(0, 1000, 800)).toBe(0);
    expect(progressRatio(100, 1000, 800)).toBe(0.5);
    expect(progressRatio(200, 1000, 800)).toBe(1);
  });

  it('treats content that fits as fully read', () => {
    expect(progressRatio(0, 800, 800)).toBe(1);
    expect(progressRatio(0, 400, 800)).toBe(1);
  });

  it('clamps out-of-range and invalid input', () => {
    expect(progressRatio(-40, 1000, 800)).toBe(0);
    expect(progressRatio(900, 1000, 800)).toBe(1);
    expect(progressRatio(Number.NaN, 1000, 800)).toBe(0);
    expect(progressRatio(10, Number.NaN, 800)).toBe(1);
  });
});

describe('scrollTopFor', () => {
  it('inverts progressRatio', () => {
    expect(scrollTopFor(0.5, 1000, 800)).toBe(100);
    expect(scrollTopFor(1, 1000, 800)).toBe(200);
    expect(progressRatio(scrollTopFor(0.37, 1400, 900), 1400, 900)).toBeCloseTo(0.37, 6);
  });

  it('has nowhere to go in a body that fits', () => {
    expect(scrollTopFor(0.6, 800, 800)).toBe(0);
    expect(scrollTopFor(0.6, 400, 800)).toBe(0);
  });

  it('clamps out-of-range and invalid input', () => {
    expect(scrollTopFor(-1, 1000, 800)).toBe(0);
    expect(scrollTopFor(4, 1000, 800)).toBe(200);
    expect(scrollTopFor(Number.NaN, 1000, 800)).toBe(0);
  });
});

describe('readingLine', () => {
  it('sits in the lower part of the viewport', () => {
    expect(readingLine(600)).toBe(240);
    expect(readingLine(800)).toBe(320);
  });

  it('keeps a floor and a ceiling for tiny and huge panes', () => {
    expect(readingLine(120)).toBe(64);
    expect(readingLine(0)).toBe(64);
    expect(readingLine(Number.NaN)).toBe(64);
    expect(readingLine(4000)).toBe(360);
  });
});

function scrollBox(top: number, scrollHeight: number, clientHeight: number): ScrollBox {
  return { element: document.createElement('div'), top, scrollHeight, clientHeight };
}

function box(scrollHeight: number, clientHeight: number): HTMLElement {
  const element = document.createElement('div');
  Object.defineProperties(element, {
    scrollHeight: { configurable: true, value: scrollHeight },
    clientHeight: { configurable: true, value: clientHeight },
  });
  return element;
}

describe('scrollingElementOf', () => {
  it('follows the box that actually overflows', () => {
    const html = box(900, 900);
    const body = box(6000, 900);
    expect(scrollingElementOf(html, body)).toBe(body);
  });

  it('stays on the scrolling element when it is the one overflowing', () => {
    const html = box(6000, 900);
    const body = box(6000, 6000);
    expect(scrollingElementOf(html, body)).toBe(html);
    expect(scrollingElementOf(html, null)).toBe(html);
  });
});

describe('scrollMarkOf', () => {
  it('scales the thumb to the visible share and never below the floor', () => {
    expect(scrollMarkOf(scrollBox(0, 4000, 800))).toEqual({ height: 160, offset: 0 });
    expect(scrollMarkOf(scrollBox(3200, 4000, 800))).toEqual({ height: 160, offset: 640 });
    expect(scrollMarkOf(scrollBox(0, 8000, 300), 32)).toEqual({ height: 32, offset: 0 });
  });

  it('draws nothing when the document fits', () => {
    expect(scrollMarkOf(scrollBox(0, 800, 800))).toEqual({ height: 0, offset: 0 });
  });
});

describe('activeSectionIndex', () => {
  const tops = [120, 500, 900];

  it('returns -1 before the first section or without sections', () => {
    expect(activeSectionIndex([], 0)).toBe(-1);
    expect(activeSectionIndex(tops, 0)).toBe(-1);
  });

  it('uses the offset so a heading just above the viewport counts', () => {
    expect(activeSectionIndex(tops, 56)).toBe(0);
    expect(activeSectionIndex(tops, 420)).toBe(0);
    expect(activeSectionIndex(tops, 460)).toBe(1);
  });

  it('keeps the last section active past the end', () => {
    expect(activeSectionIndex(tops, 5000)).toBe(2);
  });
});

describe('collectSections', () => {
  it('keeps body headings only and drops empty ones', () => {
    const doc = makeDoc(`
      <h1 class="title">Article title</h1>
      <div class="body">
        <h2> First  section </h2>
        <div><h3>Nested</h3></div>
        <h4>   </h4>
        <p>text</p>
      </div>
    `);

    const headings = collectSections(doc);
    expect(headings.map((heading) => heading.tagName)).toEqual(['H2', 'H3']);
  });

  it('describes level and collapses whitespace', () => {
    const doc = makeDoc('<div class="body"><h3>  A\n   spaced   title </h3></div>');
    const [heading] = collectSections(doc);
    expect(heading).toBeDefined();
    expect(describeSection(heading!)).toEqual({ text: 'A spaced title', level: 3 });
  });

  it('caps very long headings', () => {
    const doc = makeDoc(`<div class="body"><h2>${'x'.repeat(400)}</h2></div>`);
    const [heading] = collectSections(doc);
    expect(describeSection(heading!).text).toHaveLength(160);
  });
});

describe('sectionTop', () => {
  it('converts the viewport rect into a document offset', () => {
    const doc = makeDoc('<div class="body"><h2>One</h2></div>');
    const [heading] = collectSections(doc);
    heading!.getBoundingClientRect = () => new DOMRect(0, 42, 0, 0);

    expect(sectionTop(heading!, 700)).toBe(742);
  });
});

describe('sameSections', () => {
  it('compares length, text, and level', () => {
    const base = [{ text: 'A', level: 2 }];
    expect(sameSections(base, [{ text: 'A', level: 2 }])).toBe(true);
    expect(sameSections(base, [{ text: 'B', level: 2 }])).toBe(false);
    expect(sameSections(base, [{ text: 'A', level: 3 }])).toBe(false);
    expect(sameSections(base, [])).toBe(false);
  });
});
