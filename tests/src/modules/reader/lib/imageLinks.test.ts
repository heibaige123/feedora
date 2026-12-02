// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest';

import { stripImageLinks } from '@/modules/reader/lib/imageLinks';

const LOGO = '<p><a href="https://science.net.cn"><img src="logo.png" alt="Science"></a></p>';

describe('stripImageLinks', () => {
  it('drops an anchor that only wraps a picture', () => {
    const out = stripImageLinks(LOGO);
    expect(out).not.toContain('<a');
    expect(out).toContain('<img src="logo.png" alt="Science">');
  });

  it('drops the anchor around a picture element', () => {
    const out = stripImageLinks(
      '<a href="https://e.co"><picture><source srcset="a.webp"><img src="a.png"></picture></a>',
    );
    expect(out).not.toContain('<a');
    expect(out).toContain('<picture>');
  });

  it('keeps the anchor when it also carries text', () => {
    const html = '<a href="https://e.co"><img src="a.png"> Read more</a>';
    expect(stripImageLinks(html)).toContain('<a href="https://e.co">');
  });

  it('keeps the anchor when a caption gives it a name', () => {
    const html =
      '<a href="https://e.co"><figure><img src="a.png"><figcaption>A photo</figcaption></figure></a>';
    expect(stripImageLinks(html)).toContain('<a href="https://e.co">');
  });

  it('leaves text links alone', () => {
    const html = '<p><a href="https://e.co">Text</a></p>';
    expect(stripImageLinks(html)).toBe(html);
  });

  it('leaves a plain picture alone', () => {
    const html = '<p><img src="a.png"></p>';
    expect(stripImageLinks(html)).toBe(html);
  });

  it('skips bodies past the size gate', () => {
    const html = `${LOGO}${'x'.repeat(400_001)}`;
    expect(stripImageLinks(html)).toBe(html);
  });
});
