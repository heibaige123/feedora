import { maxCountFor } from '@/shared/lib/autoRefresh';
import type { RefreshUnit } from '@/shared/lib/autoRefresh';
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
  sidebarWidth: number;
  listWidth: number;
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
  sidebarWidth: SIDEBAR_WIDTH_DEFAULT,
  listWidth: LIST_WIDTH_DEFAULT,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseTheme(value: unknown): ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system'
    ? value
    : DEFAULT_PREFERENCES.theme;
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
    sidebarWidth: clampSidebarWidth(
      typeof value.sidebarWidth === 'number' ? value.sidebarWidth : SIDEBAR_WIDTH_DEFAULT,
    ),
    listWidth: clampListWidth(
      typeof value.listWidth === 'number' ? value.listWidth : LIST_WIDTH_DEFAULT,
    ),
  };
}
