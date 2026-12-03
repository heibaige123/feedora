import { describe, expect, it } from 'vitest';

import { detectSystemLocale, interpolate, resolveLocale } from '@/shared/i18n/types';
import { translate } from '@/shared/i18n/translate';

describe('detectSystemLocale', () => {
  it('detects Chinese locale variants', () => {
    expect(detectSystemLocale(['zh-CN'])).toBe('zh');
    expect(detectSystemLocale(['zh'])).toBe('zh');
    expect(detectSystemLocale(['zh-Hant-TW'])).toBe('zh');
  });

  it('maps English variants to en', () => {
    expect(detectSystemLocale(['en-US'])).toBe('en');
    expect(detectSystemLocale(['en-GB', 'zh-CN'])).toBe('en');
  });

  it('falls back to en for other languages', () => {
    expect(detectSystemLocale(['ja-JP'])).toBe('en');
    expect(detectSystemLocale(['de', 'fr'])).toBe('en');
    expect(detectSystemLocale([])).toBe('en');
  });

  it('picks the first recognizable language by priority', () => {
    expect(detectSystemLocale(['ja', 'zh-TW', 'en'])).toBe('zh');
  });

  it('does not read navigator when given an empty list', () => {
    expect(detectSystemLocale([])).toBe('en');
  });
});

describe('resolveLocale', () => {
  it('returns a fixed language as-is', () => {
    expect(resolveLocale('zh')).toBe('zh');
    expect(resolveLocale('en')).toBe('en');
  });

  it('runs system detection for system', () => {
    expect(resolveLocale('system')).toBe(detectSystemLocale());
  });
});

describe('interpolate', () => {
  it('replaces named placeholders', () => {
    expect(interpolate('{count} minutes', { count: 3 })).toBe('3 minutes');
    expect(interpolate('{a}-{b}', { a: 'x', b: 1 })).toBe('x-1');
  });

  it('keeps placeholders when arguments are missing', () => {
    expect(interpolate('{count} minutes')).toBe('{count} minutes');
    expect(interpolate('{missing}', { count: 1 })).toBe('{missing}');
  });
});

describe('translate', () => {
  it('returns different copy per language', () => {
    expect(translate('en', 'sidebar.view.unread')).toBe('Unread');
  });

  it('uses the _one variant when count is 1', () => {
    expect(translate('en', 'articles.subtitle.feeds', { count: 1 })).toBe('1 feed');
    expect(translate('en', 'articles.subtitle.feeds', { count: 3 })).toBe('3 feeds');
  });

  it('falls back to the plain key when no _one variant exists', () => {
    expect(
      translate('en', 'settings.transfer.imported', { count: 1, imported: 1, groups: 0 }),
    ).toBe(
      'Imported 1 feeds (0 new groups). The next automatic refresh fetches them; a single feed can also be refreshed on its own.',
    );
  });
});
