import { translate } from '@/shared/i18n/translate';
import type { Locale } from '@/shared/i18n/types';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function tag(locale: Locale): string {
  return locale === 'zh' ? 'zh-CN' : 'en';
}

// `toLocaleString` builds a formatter per call, and this runs once per list row.
const DATE_TIME = new Map<Locale, Intl.DateTimeFormat>();
const DATE_TIME_WITH_YEAR = new Map<Locale, Intl.DateTimeFormat>();

function dateTimeFormat(locale: Locale, withYear: boolean): Intl.DateTimeFormat {
  const cache = withYear ? DATE_TIME_WITH_YEAR : DATE_TIME;
  const cached = cache.get(locale);
  if (cached) return cached;
  const created = new Intl.DateTimeFormat(tag(locale), {
    year: withYear ? 'numeric' : undefined,
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  cache.set(locale, created);
  return created;
}

export function formatDateTime(iso: string | null, locale: Locale): string {
  if (!iso) return translate(locale, 'time.unknown');
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return translate(locale, 'time.unknown');

  const sameYear = date.getFullYear() === new Date().getFullYear();
  return dateTimeFormat(locale, !sameYear).format(date);
}

const RELATIVE = new Map<Locale, Intl.RelativeTimeFormat>();

function relative(locale: Locale): Intl.RelativeTimeFormat {
  const cached = RELATIVE.get(locale);
  if (cached) return cached;
  const created = new Intl.RelativeTimeFormat(tag(locale), { numeric: 'auto' });
  RELATIVE.set(locale, created);
  return created;
}

export function formatRelative(iso: string | null, locale: Locale): string {
  if (!iso) return translate(locale, 'time.unknown');
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return translate(locale, 'time.unknown');

  const diff = time - Date.now();
  const ahead = Math.abs(diff);
  if (ahead < MINUTE) return translate(locale, 'time.justNow');
  if (ahead < HOUR) return relative(locale).format(Math.round(diff / MINUTE), 'minute');
  if (ahead < DAY) return relative(locale).format(Math.round(diff / HOUR), 'hour');
  if (ahead < 7 * DAY) return relative(locale).format(Math.round(diff / DAY), 'day');
  return formatDateTime(iso, locale);
}

export function formatCount(value: number): string {
  return value > 999 ? '999+' : String(value);
}

export function readingMinutes(wordCount: number | null): number | null {
  if (!wordCount || wordCount <= 0) return null;
  return Math.max(1, Math.round(wordCount / 350));
}
