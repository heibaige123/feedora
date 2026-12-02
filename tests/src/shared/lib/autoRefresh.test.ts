import { describe, expect, it } from 'vitest';

import {
  MAX_REFRESH_MINUTES,
  autoRefreshDelay,
  maxCountFor,
  refreshIntervalMinutes,
} from '@/shared/lib/autoRefresh';

describe('refreshIntervalMinutes', () => {
  it('returns null when turned off', () => {
    expect(refreshIntervalMinutes('off', 3)).toBeNull();
  });

  it('converts each unit to minutes', () => {
    expect(refreshIntervalMinutes('minute', 30)).toBe(30);
    expect(refreshIntervalMinutes('hour', 2)).toBe(120);
    expect(refreshIntervalMinutes('day', 1)).toBe(1440);
    expect(refreshIntervalMinutes('week', 1)).toBe(10_080);
  });

  it('clamps to the 5-minute floor and the one-week ceiling', () => {
    expect(refreshIntervalMinutes('minute', 1)).toBe(5);
    expect(refreshIntervalMinutes('hour', 999)).toBe(MAX_REFRESH_MINUTES);
  });

  it('treats a non-positive count as 1', () => {
    expect(refreshIntervalMinutes('day', 0)).toBe(1440);
  });
});

describe('maxCountFor', () => {
  it('keeps the count inside what the unit can express', () => {
    expect(maxCountFor('minute')).toBe(MAX_REFRESH_MINUTES);
    expect(maxCountFor('hour')).toBe(168);
    expect(maxCountFor('day')).toBe(7);
    expect(maxCountFor('week')).toBe(1);
    expect(maxCountFor('off')).toBe(1);
  });
});

describe('autoRefreshDelay', () => {
  const interval = 60_000;

  it('fires immediately when it never ran', () => {
    expect(autoRefreshDelay(0, interval, 1_000_000)).toBe(0);
  });

  it('waits for the remainder of the interval', () => {
    expect(autoRefreshDelay(1_000_000, interval, 1_020_000)).toBe(40_000);
  });

  it('fires immediately when the deadline has passed', () => {
    expect(autoRefreshDelay(1_000_000, interval, 9_000_000)).toBe(0);
  });

  it('never exceeds one interval', () => {
    expect(autoRefreshDelay(1_000_000, interval, 1_000_000)).toBe(interval);
  });
});
