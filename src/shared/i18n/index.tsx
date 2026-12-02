import { useCallback, useMemo } from 'react';

import { useLocalePreference } from '@/shared/stores/preferences';
import { translate } from './translate';
import type { MessageKey } from './translate';
import type { Locale, MessageParams } from './types';
import { resolveLocale } from './types';

export type { Locale, LocalePreference, MessageParams } from './types';
export { detectSystemLocale, documentLanguage, resolveLocale } from './types';
export { translate } from './translate';
export type { MessageKey } from './translate';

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
