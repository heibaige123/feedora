// The tuple is the single definition: the type, the preferences schema and the
// settings picker all read it, so a new unit cannot exist in one place only.
export const REFRESH_UNITS = ['off', 'hour', 'day', 'week', 'minute'] as const;

export type RefreshUnit = (typeof REFRESH_UNITS)[number];

const REFRESH_UNIT_MINUTES: Record<Exclude<RefreshUnit, 'off'>, number> = {
  minute: 1,
  hour: 60,
  day: 1440,
  week: 10_080,
};

export const MIN_REFRESH_MINUTES = 5;
export const MAX_REFRESH_MINUTES = 10_080;

const LAST_RUN_KEY = 'feedora.auto-refresh.v1';

export function refreshIntervalMinutes(unit: RefreshUnit, count: number): number | null {
  if (unit === 'off') return null;
  const amount = REFRESH_UNIT_MINUTES[unit] * Math.max(1, Math.trunc(count));
  return Math.min(Math.max(amount, MIN_REFRESH_MINUTES), MAX_REFRESH_MINUTES);
}

export function maxCountFor(unit: RefreshUnit): number {
  if (unit === 'off') return 1;
  return Math.max(1, Math.floor(MAX_REFRESH_MINUTES / REFRESH_UNIT_MINUTES[unit]));
}

export function autoRefreshDelay(lastRunAt: number, intervalMs: number, now: number): number {
  if (lastRunAt <= 0) return 0;
  return Math.min(Math.max(lastRunAt + intervalMs - now, 0), intervalMs);
}

export function readLastAutoRefresh(): number {
  try {
    const raw = Number(localStorage.getItem(LAST_RUN_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

export function writeLastAutoRefresh(at: number): void {
  try {
    localStorage.setItem(LAST_RUN_KEY, String(at));
  } catch {
    // Storage unavailable; the in-memory timestamp still prevents a tight loop.
  }
}
