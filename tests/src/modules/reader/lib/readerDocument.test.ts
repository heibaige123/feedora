// @vitest-environment happy-dom

import { beforeAll, describe, expect, it } from 'vitest';

import { loadDiagrams } from '@/modules/reader/lib/diagrams';
import { loadHighlight } from '@/modules/reader/lib/highlight';
import { buildDocument } from '@/modules/reader/lib/readerDocument';
import { transformCodeBlocks } from '@/modules/reader/lib/codeBlocks';
import type { ReaderOptions } from '@/modules/reader/lib/readerDocument';

const HTML = `<p>Body</p>
<pre><code class="language-go">type Marshaler interface {
}
</code></pre>`;

const base: ReaderOptions = { codeWrap: false, showCodeLanguage: true, highlight: true };

const palette = { bg: '#ffffff', fg: '#1c1c1e', muted: '#66615a' };
const DIAGRAM = `<pre><code class="language-mermaid">flowchart LR
  A["One"] --> B["Two"]
</code></pre>`;

// Both code renderers are lazily imported modules; the app warms them on demand.
beforeAll(async () => {
  await loadHighlight();
  await loadDiagrams();
});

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

describe('mermaid fences', () => {
  it('draws the diagram in the host and keeps the fence source for copying', () => {
    const out = transformCodeBlocks(DIAGRAM, base, 'en', palette);
    expect(out).toContain('class="code-diagram"');
    expect(out).toContain('src="data:image/svg+xml;charset=utf-8,%3Csvg');
    expect(out).toContain('alt="Diagram"');
    expect(out).not.toContain('<pre');
    expect(out).toContain('data-code="flowchart LR');
    expect(out).toContain('>mermaid<');
  });

  it('never asks Google for a font, whatever the platform', () => {
    const out = transformCodeBlocks(DIAGRAM, base, 'en', palette);
    expect(out).not.toContain('fonts.googleapis.com');
    expect(out).not.toContain('@import');
  });

  it('finds the fence language on a wrapper element', () => {
    const wrapped =
      '<div class="language-mermaid vp-adaptive-theme"><pre class="shiki"><code>flowchart LR\n  A["One"] --> B["Two"]</code></pre></div>';
    const out = transformCodeBlocks(wrapped, base, 'en', palette);
    expect(out).toContain('class="code-diagram"');
    expect(out).not.toContain('<pre');
  });

  it('leaves families the renderer does not draw as a code block', () => {
    const gantt = '<pre><code class="language-mermaid">gantt\n  title T</code></pre>';
    const out = transformCodeBlocks(gantt, base, 'en', palette);
    expect(out).toContain('<pre');
    expect(out).not.toContain('code-diagram');
    expect(out).toContain('>mermaid<');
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
    digest: null,
    bodyPending: false,
    excerptOnly: false,
    scrollRatio: 0,
  };

  const theme = { background: '#ffffff', dark: false };
  const digest = {
    text: 'First extracted sentence. Second extracted sentence.',
    sentences: ['First extracted sentence.', 'Second extracted sentence.'],
    language: 'en',
    sentenceCount: 12,
    summarySentenceCount: 2,
    algorithm: 'textrank-v1',
    processingTimeMs: 4,
  };

  it('puts the extracted summary above the body, never inside it', () => {
    const doc = buildDocument({ ...detail, digest }, theme, base, 'en');
    expect(doc).toContain('class="digest"');
    expect(doc).toContain('First extracted sentence.');
    expect(doc.indexOf('class="digest"')).toBeLessThan(doc.indexOf('class="body"'));
  });

  it('leaves the block out when the article has no digest', () => {
    const doc = buildDocument({ ...detail, digest: null }, theme, base, 'en');
    expect(doc).not.toContain('class="digest"');
  });

  it('escapes the extracted text like any other untrusted string', () => {
    const doc = buildDocument(
      { ...detail, digest: { ...digest, text: '<script>alert(1)</script>' } },
      theme,
      base,
      'en',
    );
    expect(doc).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(doc).not.toContain('<script>alert(1)');
  });

  it('ships the token colours, not just the spans', () => {
    const doc = buildDocument(detail, theme, base, 'en');
    expect(doc).toContain('.hljs-keyword');
    expect(doc).toContain('hljs-comment');
  });

  it('ships the diagram surface so a rendered fence stays inside the column', () => {
    const doc = buildDocument(detail, theme, base, 'en');
    expect(doc).toContain('.code-diagram {');
    expect(doc).toContain('.code-diagram img');
  });

  it("drops a picture's own link before the body reaches the iframe", () => {
    const doc = buildDocument(
      {
        ...detail,
        contentHtml: '<p><a href="https://e.co"><img src="logo.png" alt="Logo"></a></p>',
        digest: null,
      },
      theme,
      base,
      'en',
    );
    expect(doc).not.toContain('<a href="https://e.co">');
    expect(doc).toContain('<img src="logo.png"');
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

  it('pins script-src none so the sandbox can allow scripts for parent listeners only', () => {
    const doc = buildDocument(detail, theme, base, 'en');
    expect(doc).toContain("default-src 'none'");
    expect(doc).toContain("script-src 'none'");
  });

  it('keeps the native bar invisible and ships the mark the host drives', () => {
    const doc = buildDocument(detail, theme, base, 'en');
    expect(doc).toContain(
      '::-webkit-scrollbar-thumb { border-radius: 999px; background-color: transparent; }',
    );
    expect(doc).toContain('::-webkit-scrollbar-track');
    expect(doc).toContain('<div class="scroll-mark" aria-hidden></div>');
    expect(doc).toContain('.scroll-mark {');
  });

  it('applies wrapping only when asked', () => {
    expect(buildDocument(detail, theme, base, 'en')).toContain('white-space: pre');
    expect(buildDocument(detail, theme, { ...base, codeWrap: true }, 'en')).toContain(
      'white-space: pre-wrap',
    );
  });
});
