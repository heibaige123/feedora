import { describe, expect, it } from 'vitest';

import { DEFAULT_PREFERENCES, parsePreferences } from '@/shared/stores/preferences/parse';

const stored = {
  theme: 'dark',
  density: 'compact',
  codeWrap: true,
  showCodeLanguage: false,
  highlightCode: false,
  openMode: 'browser',
  refreshUnit: 'hour',
  refreshCount: 3,
  locale: 'en',
  translateTarget: 'ja',
  translateReplace: true,
  articleSummary: false,
  sidebarWidth: 288,
  listWidth: 420,
  trayShowIcon: false,
  trayShowCount: true,
  trayShowZero: true,
  trayClick: 'window',
};

describe('parsePreferences', () => {
  it('falls back to defaults for empty or malformed values', () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences('{"theme":"dark"}')).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences([])).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences(42)).toEqual(DEFAULT_PREFERENCES);
  });

  it('keeps a complete current object as-is', () => {
    expect(parsePreferences(stored)).toEqual(stored);
  });

  it('discards a partial object instead of merging it', () => {
    expect(parsePreferences({ theme: 'light' })).toEqual(DEFAULT_PREFERENCES);
    const missing: Record<string, unknown> = { ...stored };
    delete missing['trayClick'];
    expect(parsePreferences(missing)).toEqual(DEFAULT_PREFERENCES);
  });

  it('discards an object with keys this build does not know', () => {
    expect(parsePreferences({ ...stored, retiredKey: true })).toEqual(DEFAULT_PREFERENCES);
  });

  it('discards the whole object when any value is invalid', () => {
    expect(parsePreferences({ ...stored, theme: 'solarized' })).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences({ ...stored, density: 'cozy' })).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences({ ...stored, openMode: 'window' })).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences({ ...stored, refreshUnit: 'month' })).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences({ ...stored, locale: 'ja' })).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences({ ...stored, translateTarget: 'xx' })).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences({ ...stored, trayClick: 'popover' })).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences({ ...stored, codeWrap: 'true' })).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences({ ...stored, sidebarWidth: Number.NaN })).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences({ ...stored, listWidth: '420' })).toEqual(DEFAULT_PREFERENCES);
  });

  it('clamps the refresh count to the unit maximum', () => {
    expect(
      parsePreferences({ ...stored, refreshUnit: 'week', refreshCount: 999 }).refreshCount,
    ).toBe(1);
    expect(
      parsePreferences({ ...stored, refreshUnit: 'minute', refreshCount: 99_999 }).refreshCount,
    ).toBe(10_080);
    expect(parsePreferences({ ...stored, refreshUnit: 'day', refreshCount: 0 })).toEqual(
      DEFAULT_PREFERENCES,
    );
    expect(parsePreferences({ ...stored, refreshUnit: 'day', refreshCount: 2.5 })).toEqual(
      DEFAULT_PREFERENCES,
    );
  });

  it('clamps the stored widths to the supported range', () => {
    expect(parsePreferences({ ...stored, sidebarWidth: 400 }).sidebarWidth).toBe(300);
    expect(parsePreferences({ ...stored, sidebarWidth: 120 }).sidebarWidth).toBe(256);
    expect(parsePreferences({ ...stored, sidebarWidth: 288.4 }).sidebarWidth).toBe(288);
    expect(parsePreferences({ ...stored, listWidth: 900 }).listWidth).toBe(600);
    expect(parsePreferences({ ...stored, listWidth: 100 }).listWidth).toBe(300);
  });
});
