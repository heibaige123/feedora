import { describe, expect, it } from 'vitest';

import { highlightCode, resolveLanguage } from '@/modules/reader/lib/highlightRuntime';

describe('resolveLanguage', () => {
  it('maps aliases to registered languages', () => {
    expect(resolveLanguage('ts')).toBe('typescript');
    expect(resolveLanguage('golang')).toBe(null);
    expect(resolveLanguage('go')).toBe('go');
    expect(resolveLanguage('Language-GO')).toBe('go');
    expect(resolveLanguage(null)).toBe(null);
  });
});

describe('highlightCode', () => {
  it('emits token spans for Go', () => {
    const html = highlightCode('type Marshaler interface {}', 'go');
    expect(html).toContain('hljs-keyword');
    expect(html).toContain('Marshaler');
  });

  it('emits token spans through aliases', () => {
    const html = highlightCode('const x: number = 1', 'ts');
    expect(html).toContain('hljs-keyword');
  });

  it('returns null for unknown languages when the snippet is too short to auto-detect', () => {
    expect(highlightCode('x', 'brainfuck')).toBe(null);
  });
});
