import { useCallback, useMemo } from 'react';

import { useLocalePreference } from '@/stores/preferences';
import { translate } from '@/i18n/translate';
import type { MessageKey } from '@/i18n/translate';
import type { Locale, MessageParams } from '@/i18n/types';
import { resolveLocale } from '@/i18n/types';

export type { Locale, LocalePreference, MessageParams } from '@/i18n/types';
export { detectSystemLocale, documentLanguage, resolveLocale } from '@/i18n/types';
export { translate } from '@/i18n/translate';
export type { MessageKey } from '@/i18n/translate';

export interface I18n {
  locale: Locale;
  t: (key: MessageKey, params?: MessageParams) => string;
}

export function useLocale(): Locale {
  return resolveLocale(useLocalePreference());
}

export function useI18n(): I18n {
  const locale = useLocale();
  const t = useCallback(
    (key: MessageKey, params?: MessageParams) => translate(locale, key, params),
    [locale],
  );
  const value = useMemo<I18n>(() => ({ locale, t }), [locale, t]);

  return value;
}
