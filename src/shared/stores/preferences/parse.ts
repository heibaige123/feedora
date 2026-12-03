import { maxCountFor } from '@/shared/lib/autoRefresh';
import type { RefreshUnit } from '@/shared/lib/autoRefresh';
import { isLanguageCode } from '@/shared/lib/languages';
import type { LanguageCode } from '@/shared/lib/languages';
import {
  SIDEBAR_WIDTH_DEFAULT,
  LIST_WIDTH_DEFAULT,
  clampListWidth,
  clampSidebarWidth,
} from '@/shared/lib/layout';
import type { LocalePreference } from '@/shared/i18n/types';

export type { LocalePreference };

export type ThemeMode = 'system' | 'light' | 'dark';
export type Density = 'comfortable' | 'compact';

export type OpenMode = 'reader' | 'browser';

/** Left click on the menu-bar icon: drop the menu or bring the window forward. */
export type TrayClick = 'menu' | 'window';

// `app` follows the interface language until the reader picks something else.
export type TranslateTarget = 'app' | LanguageCode;

export interface Preferences {
  theme: ThemeMode;
  density: Density;
  codeWrap: boolean;
  showCodeLanguage: boolean;
  highlightCode: boolean;
  openMode: OpenMode;
  refreshUnit: RefreshUnit;
  refreshCount: number;
  locale: LocalePreference;
  translateTarget: TranslateTarget;
  translateReplace: boolean;
  articleSummary: boolean;
  sidebarWidth: number;
  listWidth: number;
  trayShowIcon: boolean;
  trayShowCount: boolean;
  trayShowZero: boolean;
  trayClick: TrayClick;
}

export const STORAGE_KEY = 'feedora.preferences.v1';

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// The stored blob is written by this build and nothing else: Feedora has no
// released predecessor, so there is no older shape to merge into. A blob that
// does not match the current key set and value ranges is discarded as a whole.
const KEYS = Object.keys(DEFAULT_PREFERENCES);

function hasCurrentKeys(value: Record<string, unknown>): boolean {
  const keys = Object.keys(value);
  return keys.length === KEYS.length && KEYS.every((key) => key in value);
}

function oneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (list as readonly string[]).includes(value);
}

const THEMES = ['system', 'light', 'dark'] as const;
const DENSITIES = ['comfortable', 'compact'] as const;
const OPEN_MODES = ['reader', 'browser'] as const;
const REFRESH_UNITS = ['off', 'hour', 'day', 'week', 'minute'] as const;
const LOCALES = ['system', 'zh', 'en'] as const;
const TRAY_CLICKS = ['menu', 'window'] as const;

export function parsePreferences(value: unknown): Preferences {
  if (!isRecord(value) || !hasCurrentKeys(value)) return DEFAULT_PREFERENCES;

  const {
    theme,
    density,
    codeWrap,
    showCodeLanguage,
    highlightCode,
    openMode,
    refreshUnit,
    refreshCount,
    locale,
    translateTarget,
    translateReplace,
    articleSummary,
    sidebarWidth,
    listWidth,
    trayShowIcon,
    trayShowCount,
    trayShowZero,
    trayClick,
  } = value;

  if (
    !oneOf(THEMES, theme) ||
    !oneOf(DENSITIES, density) ||
    typeof codeWrap !== 'boolean' ||
    typeof showCodeLanguage !== 'boolean' ||
    typeof highlightCode !== 'boolean' ||
    !oneOf(OPEN_MODES, openMode) ||
    !oneOf(REFRESH_UNITS, refreshUnit) ||
    typeof refreshCount !== 'number' ||
    !Number.isInteger(refreshCount) ||
    refreshCount < 1 ||
    !oneOf(LOCALES, locale) ||
    (translateTarget !== 'app' && !isLanguageCode(translateTarget)) ||
    typeof translateReplace !== 'boolean' ||
    typeof articleSummary !== 'boolean' ||
    typeof sidebarWidth !== 'number' ||
    !Number.isFinite(sidebarWidth) ||
    typeof listWidth !== 'number' ||
    !Number.isFinite(listWidth) ||
    typeof trayShowIcon !== 'boolean' ||
    typeof trayShowCount !== 'boolean' ||
    typeof trayShowZero !== 'boolean' ||
    !oneOf(TRAY_CLICKS, trayClick)
  ) {
    return DEFAULT_PREFERENCES;
  }

  return {
    theme,
    density,
    codeWrap,
    showCodeLanguage,
    highlightCode,
    openMode,
    refreshUnit,
    refreshCount: Math.min(refreshCount, maxCountFor(refreshUnit)),
    locale,
    translateTarget,
    translateReplace,
    articleSummary,
    sidebarWidth: clampSidebarWidth(sidebarWidth),
    listWidth: clampListWidth(listWidth),
    trayShowIcon,
    trayShowCount,
    trayShowZero,
    trayClick,
  };
}
