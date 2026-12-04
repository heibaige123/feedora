import { z } from 'zod';

import { REFRESH_UNITS, maxCountFor } from '@/shared/lib/autoRefresh';
import { isLanguageCode } from '@/shared/lib/languages';
import type { LanguageCode } from '@/shared/lib/languages';
import {
  LIST_WIDTH_DEFAULT,
  SIDEBAR_WIDTH_DEFAULT,
  clampListWidth,
  clampSidebarWidth,
} from '@/shared/lib/layout';
import type { LocalePreference } from '@/shared/i18n/types';

export type { LocalePreference };

const themeMode = z.enum(['system', 'light', 'dark']);
const density = z.enum(['comfortable', 'compact']);
const openMode = z.enum(['reader', 'browser']);
const trayClick = z.enum(['menu', 'window']);
const localePreference = z.enum(['system', 'zh', 'en']);
const languageCode = z.custom<LanguageCode>(isLanguageCode);

export type ThemeMode = z.infer<typeof themeMode>;
export type Density = z.infer<typeof density>;
export type OpenMode = z.infer<typeof openMode>;
/** Left click on the menu-bar icon: drop the menu or bring the window forward. */
export type TrayClick = z.infer<typeof trayClick>;
/** `app` follows the interface language until the reader picks something else. */
export type TranslateTarget = 'app' | LanguageCode;

export const STORAGE_KEY = 'feedora.preferences.v1';

// The stored blob is written by this build and nothing else: Feedora has no
// released predecessor, so there is no older shape to merge into. `strictObject`
// is what discards a blob carrying a key this build does not know, and one
// invalid value falls back for the whole object rather than keeping half a state.
const preferences = z
  .strictObject({
    theme: themeMode,
    density,
    codeWrap: z.boolean(),
    showCodeLanguage: z.boolean(),
    highlightCode: z.boolean(),
    openMode,
    refreshUnit: z.enum(REFRESH_UNITS),
    // `int` rejects a fractional count, `min` the stored 0 an older picker allowed.
    refreshCount: z.number().int().min(1),
    locale: localePreference,
    translateTarget: z.union([z.literal('app'), languageCode]),
    translateReplace: z.boolean(),
    articleSummary: z.boolean(),
    // `z.number()` refuses NaN, which is what a hand-edited blob can carry.
    sidebarWidth: z.number(),
    listWidth: z.number(),
    trayShowIcon: z.boolean(),
    trayShowCount: z.boolean(),
    trayShowZero: z.boolean(),
    trayClick,
  })
  .transform((value) => ({
    ...value,
    refreshCount: Math.min(value.refreshCount, maxCountFor(value.refreshUnit)),
    sidebarWidth: clampSidebarWidth(value.sidebarWidth),
    listWidth: clampListWidth(value.listWidth),
  }));

export type Preferences = z.infer<typeof preferences>;

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'system',
  density: 'comfortable',
  codeWrap: false,
  showCodeLanguage: true,
  highlightCode: true,
  openMode: 'reader',
  refreshUnit: 'off',
  refreshCount: 1,
  locale: 'system',
  translateTarget: 'app',
  translateReplace: false,
  articleSummary: true,
  sidebarWidth: SIDEBAR_WIDTH_DEFAULT,
  listWidth: LIST_WIDTH_DEFAULT,
  trayShowIcon: true,
  trayShowCount: true,
  trayShowZero: false,
  trayClick: 'menu',
};

export function parsePreferences(value: unknown): Preferences {
  const parsed = preferences.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_PREFERENCES;
}
