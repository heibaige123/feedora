import { describe, expect, it } from 'vitest';

import { feedIconColor, feedInitial } from '@/features/feeds/lib/feedIcon';

describe('feedInitial', () => {
  it('takes the first character and upper-cases it', () => {
    expect(feedInitial('The Verge')).toBe('T');
    expect(feedInitial('the verge')).toBe('T');
  });

  it('keeps non-Latin text as-is and ignores surrounding whitespace', () => {
    expect(feedInitial('  こんにちは ')).toBe('こ');
  });

  it('falls back to ? for an unnamed feed', () => {
    expect(feedInitial('')).toBe('?');
    expect(feedInitial('   ')).toBe('?');
  });

  it('does not split an emoji in half', () => {
    expect(feedInitial('🍎 MacRumors')).toBe('🍎');
  });
});

describe('feedIconColor', () => {
  it('is stable for the same title', () => {
    expect(feedIconColor('The Verge')).toBe(feedIconColor('The Verge'));
    expect(feedIconColor(' The Verge ')).toBe(feedIconColor('The Verge'));
  });

  it('always returns a palette colour', () => {
    for (const title of ['', 'Vox', 'こんにちは', '🍎 MacRumors']) {
      expect(feedIconColor(title)).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('spreads a realistic sidebar over several colours', () => {
    const titles = ['The Verge', 'Vox', 'MacRumors', 'こんにちは', 'Hacker News', 'Kottke.org'];
    expect(new Set(titles.map(feedIconColor)).size).toBeGreaterThan(3);
  });
});
