export type Locale = 'zh' | 'en';

export type LocalePreference = 'system' | Locale;

export type MessageParams = Record<string, string | number>;

export function detectSystemLocale(languages?: readonly string[]): Locale {
  const tags = languages ?? (typeof navigator === 'undefined' ? [] : navigator.languages);
  for (const tag of tags) {
    const lower = tag.toLowerCase();
    if (lower.startsWith('zh')) return 'zh';
    if (lower.startsWith('en')) return 'en';
  }
  return 'en';
}

export function documentLanguage(locale: Locale): string {
  return locale === 'zh' ? 'zh-CN' : 'en';
}

export function resolveLocale(preference: LocalePreference): Locale {
  return preference === 'system' ? detectSystemLocale() : preference;
}

export function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}
