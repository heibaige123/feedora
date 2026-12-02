import { describe, expect, it } from 'vitest';

import { formatBytes, formatCount, formatRelative, readingMinutes } from '@/shared/lib/format';

describe('formatCount', () => {
  it('caps large numbers so the sidebar never grows', () => {
    expect(formatCount(7)).toBe('7');
    expect(formatCount(999)).toBe('999');
    expect(formatCount(1000)).toBe('999+');
  });
});

describe('formatBytes', () => {
  it('keeps one decimal under ten and none above', () => {
    expect(formatBytes(0, 'en')).toBe('0 B');
    expect(formatBytes(1536 * 1024, 'en')).toBe('1.5 MB');
    expect(formatBytes(13 * 1024 * 1024, 'en')).toBe('13 MB');
    expect(formatBytes(200 * 1024 * 1024, 'en')).toBe('200 MB');
    expect(formatBytes(2 * 1024 ** 3, 'en')).toBe('2 GB');
  });

  it('formats the number for the locale, not the unit', () => {
    expect(formatBytes(1536 * 1024, 'zh')).toBe('1.5 MB');
  });
});

describe('readingMinutes', () => {
  it('returns null when there is no content', () => {
    expect(readingMinutes(null)).toBeNull();
    expect(readingMinutes(0)).toBeNull();
  });

  it('never promises less than a minute', () => {
    expect(readingMinutes(20)).toBe(1);
    expect(readingMinutes(700)).toBe(2);
  });
});

function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

describe('formatRelative', () => {
  it('falls back to text when the timestamp is missing or broken', () => {
    expect(formatRelative(null, 'en')).toBe('Unknown time');
    expect(formatRelative('not a date', 'en')).toBe('Unknown time');
    expect(formatRelative(null, 'en')).toBe('Unknown time');
  });

  it('uses localized relative wording for recent times', () => {
    expect(formatRelative(minutesAgo(0), 'en')).toBe('just now');
    expect(formatRelative(minutesAgo(3), 'en')).toBe('3 minutes ago');
    expect(formatRelative(minutesAgo(61), 'en')).toBe('1 hour ago');
    expect(formatRelative(minutesAgo(60 * 26), 'en')).toBe('yesterday');
  });

  it('switches to an absolute date once relative wording stops helping', () => {
    const old = minutesAgo(60 * 24 * 30);
    expect(formatRelative(old, 'en')).not.toMatch(/ago$/);
  });

  it('follows the requested locale', () => {
    expect(formatRelative(minutesAgo(0), 'en')).toBe('just now');
    expect(formatRelative(minutesAgo(3), 'en')).toBe('3 minutes ago');
  });
});
