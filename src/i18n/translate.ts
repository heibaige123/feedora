import { enUi } from '@/i18n/en/ui';
import { zhUi } from '@/i18n/zh/ui';
import { interpolate } from '@/i18n/types';
import type { Locale, MessageParams } from '@/i18n/types';

export type MessageKey = keyof typeof zhUi;

const MESSAGES: Record<Locale, Record<string, string>> = { zh: zhUi, en: enUi };

export function translate(locale: Locale, key: MessageKey, params?: MessageParams): string {
  const table = MESSAGES[locale];
  if (params?.['count'] === 1) {
    const singular = table[`${key}_one`];
    if (singular !== undefined) return interpolate(singular, params);
  }
  return interpolate(table[key] ?? key, params);
}
