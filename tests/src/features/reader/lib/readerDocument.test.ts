// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest';

import { buildDocument } from '@/features/reader/lib/readerDocument';
import { transformCodeBlocks } from '@/features/reader/lib/codeBlocks';
import type { ReaderOptions } from '@/features/reader/lib/readerDocument';

const HTML = `<p>Body</p>
<pre><code class="language-go">type Marshaler interface {
}
</code></pre>`;

const base: ReaderOptions = { codeWrap: false, showCodeLanguage: true, highlight: true };

describe('transformCodeBlocks', () => {
  it('highlights code and adds a language bar', () => {
    const out = transformCodeBlocks(HTML, base);
    expect(out).toContain('hljs-keyword');
    expect(out).toContain('class="code-meta"');
    expect(out).toContain('>go<');
  });

  it('skips highlighting when the option is off but keeps the language bar', () => {
    const out = transformCodeBlocks(HTML, { ...base, highlight: false });
    expect(out).not.toContain('hljs-keyword');
    expect(out).toContain('class="code-meta"');
  });

  it('always adds a copy button, even with every display option off', () => {
    const out = transformCodeBlocks(HTML, {
      codeWrap: true,
      showCodeLanguage: false,
      highlight: false,
    });
    expect(out).toContain('class="code-copy"');
    expect(out).not.toContain('code-lang');
  });

  it('localizes the copy button and swaps the label after copying', () => {
    const out = transformCodeBlocks(HTML, base, 'en');
    expect(out).toContain('aria-label="Copy code"');
    expect(out).toContain('data-copied-label="Copied"');
  });
});

describe('buildDocument', () => {
  const detail = {
    id: 'a1',
    url: null,
    title: 'Title',
    author: null,
    summary: null,
    imageUrl: null,
    siteName: null,
    publishedAt: null,
    firstSeenAt: '2026-12-01T00:00:00.000Z',
    isRead: false,
    isStarred: false,
    feedId: null,
    feedTitle: null,
    contentHtml: HTML,
    contentSource: 'feed',
    wordCount: 10,
  };

  const theme = { background: '#ffffff', dark: false };

  it('ships the token colours, not just the spans', () => {
    const doc = buildDocument(detail, theme, base, 'en');
    expect(doc).toContain('.hljs-keyword');
    expect(doc).toContain('hljs-comment');
  });

  it('adds a base element so relative URLs resolve against the article', () => {
    const doc = buildDocument(
      { ...detail, url: 'https://e.com/posts/1?a=1&b=2' },
      theme,
      base,
      'en',
    );
    expect(doc).toContain('<base href="https://e.com/posts/1?a=1&amp;b=2">');
  });

  it('escapes quotes in the base URL so it cannot break out of the attribute', () => {
    const doc = buildDocument({ ...detail, url: 'https://e.com/a"onload="x' }, theme, base, 'en');
    expect(doc).toContain('&quot;');
    expect(doc).not.toContain('"onload="x');
  });

  it('applies wrapping only when asked', () => {
    expect(buildDocument(detail, theme, base, 'en')).toContain('white-space: pre');
    expect(buildDocument(detail, theme, { ...base, codeWrap: true }, 'en')).toContain(
      'white-space: pre-wrap',
    );
  });
});
