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

function parseTheme(value: unknown): ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system'
    ? value
    : DEFAULT_PREFERENCES.theme;
}

function parseTranslateTarget(value: unknown): TranslateTarget {
  return value === 'app' || isLanguageCode(value) ? value : DEFAULT_PREFERENCES.translateTarget;
}

function parseLocale(value: unknown): LocalePreference {
  return value === 'zh' || value === 'en' ? value : DEFAULT_PREFERENCES.locale;
}

function parseRefreshUnit(value: unknown): RefreshUnit {
  return value === 'hour' || value === 'day' || value === 'week' || value === 'minute'
    ? value
    : DEFAULT_PREFERENCES.refreshUnit;
}

function parseRefreshCount(value: unknown, unit: RefreshUnit): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    return DEFAULT_PREFERENCES.refreshCount;
  }
  return Math.min(value, maxCountFor(unit));
}

export function parsePreferences(value: unknown): Preferences {
  if (!isRecord(value)) return DEFAULT_PREFERENCES;
  const refreshUnit = parseRefreshUnit(value.refreshUnit);
  return {
    theme: parseTheme(value.theme),
    density: value.density === 'compact' ? 'compact' : 'comfortable',
    codeWrap: value.codeWrap === true,
    showCodeLanguage: value.showCodeLanguage !== false,
    highlightCode: value.highlightCode !== false,
    openMode: value.openMode === 'browser' ? 'browser' : 'reader',
    refreshUnit,
    refreshCount: parseRefreshCount(value.refreshCount, refreshUnit),
    locale: parseLocale(value.locale),
    translateTarget: parseTranslateTarget(value.translateTarget),
    translateReplace: value.translateReplace === true,
    // Summaries ship on: the block is quiet and one toggle turns it off.
    articleSummary: value.articleSummary !== false,
    sidebarWidth: clampSidebarWidth(
      typeof value.sidebarWidth === 'number' ? value.sidebarWidth : SIDEBAR_WIDTH_DEFAULT,
    ),
    listWidth: clampListWidth(
      typeof value.listWidth === 'number' ? value.listWidth : LIST_WIDTH_DEFAULT,
    ),
    // The icon and its count are on by default; the zero state is opt-in noise.
    trayShowIcon: value.trayShowIcon !== false,
    trayShowCount: value.trayShowCount !== false,
    trayShowZero: value.trayShowZero === true,
    trayClick: value.trayClick === 'window' ? 'window' : 'menu',
  };
}
