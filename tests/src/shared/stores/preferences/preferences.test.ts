import { describe, expect, it } from 'vitest';

import { DEFAULT_PREFERENCES, parsePreferences } from '@/shared/stores/preferences/parse';

describe('parsePreferences', () => {
  it('falls back to defaults for empty or malformed values', () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences('{"theme":"dark"}')).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences([])).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences(42)).toEqual(DEFAULT_PREFERENCES);
  });

  it('keeps valid values as-is', () => {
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
    expect(parsePreferences(stored)).toEqual(stored);
  });

  it('fills missing fields from defaults', () => {
    expect(parsePreferences({ theme: 'light' })).toEqual({
      ...DEFAULT_PREFERENCES,
      theme: 'light',
    });
  });

  it('falls back to defaults for invalid enum values', () => {
    const parsed = parsePreferences({
      theme: 'solarized',
      density: 'cozy',
      openMode: 'window',
      refreshUnit: 'month',
      locale: 'ja',
    });
    expect(parsed.theme).toBe('system');
    expect(parsed.density).toBe('comfortable');
    expect(parsed.openMode).toBe('reader');
    expect(parsed.refreshUnit).toBe('off');
    expect(parsed.locale).toBe('system');
  });

  it('requires strict true/false for boolean fields', () => {
    expect(parsePreferences({ codeWrap: 'true' }).codeWrap).toBe(false);
    expect(parsePreferences({ showCodeLanguage: false }).showCodeLanguage).toBe(false);
    expect(parsePreferences({ showCodeLanguage: 'no' }).showCodeLanguage).toBe(true);
  });

  it('clamps the refresh count to the unit maximum', () => {
    expect(parsePreferences({ refreshUnit: 'week', refreshCount: 999 }).refreshCount).toBe(1);
    expect(parsePreferences({ refreshUnit: 'minute', refreshCount: 99_999 }).refreshCount).toBe(
      10_080,
    );
    expect(parsePreferences({ refreshUnit: 'day', refreshCount: 0 }).refreshCount).toBe(1);
    expect(parsePreferences({ refreshUnit: 'day', refreshCount: 2.5 }).refreshCount).toBe(1);
  });

  it('clamps the sidebar width to the supported range', () => {
    expect(parsePreferences({}).sidebarWidth).toBe(256);
    expect(parsePreferences({ sidebarWidth: '300' }).sidebarWidth).toBe(256);
    expect(parsePreferences({ sidebarWidth: Number.NaN }).sidebarWidth).toBe(256);
    expect(parsePreferences({ sidebarWidth: 400 }).sidebarWidth).toBe(300);
    expect(parsePreferences({ sidebarWidth: 120 }).sidebarWidth).toBe(256);
    expect(parsePreferences({ sidebarWidth: 288.4 }).sidebarWidth).toBe(288);
  });

  it('defaults the menu bar to an icon with the count and no zero', () => {
    const parsed = parsePreferences({});
    expect(parsed.trayShowIcon).toBe(true);
    expect(parsed.trayShowCount).toBe(true);
    expect(parsed.trayShowZero).toBe(false);
    expect(parsed.trayClick).toBe('menu');
  });

  it('only accepts known menu bar values', () => {
    expect(parsePreferences({ trayClick: 'popover' }).trayClick).toBe('menu');
    expect(parsePreferences({ trayClick: 'window' }).trayClick).toBe('window');
    expect(parsePreferences({ trayShowIcon: 'no' }).trayShowIcon).toBe(true);
    expect(parsePreferences({ trayShowZero: 'true' }).trayShowZero).toBe(false);
  });

  it('clamps the list width to the hard range (window-fit clamping lives in useListWidth)', () => {
    expect(parsePreferences({}).listWidth).toBe(380);
    expect(parsePreferences({ listWidth: '420' }).listWidth).toBe(380);
    expect(parsePreferences({ listWidth: Number.NaN }).listWidth).toBe(380);
    expect(parsePreferences({ listWidth: 900 }).listWidth).toBe(600);
    expect(parsePreferences({ listWidth: 100 }).listWidth).toBe(300);
    expect(parsePreferences({ listWidth: 419.6 }).listWidth).toBe(420);
  });
});
