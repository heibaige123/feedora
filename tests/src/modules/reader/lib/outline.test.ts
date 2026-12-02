// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest';

import {
  activeSectionIndex,
  collectSections,
  describeSection,
  progressRatio,
  sameSections,
  sectionTop,
} from '@/modules/reader/lib/outline';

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
