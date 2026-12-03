import { create } from 'zustand';

import { documentLanguage, resolveLocale } from '@/shared/i18n/types';
import type { RefreshUnit } from '@/shared/lib/autoRefresh';
import { DEFAULT_PREFERENCES, STORAGE_KEY, parsePreferences } from './parse';
import type {
  Density,
  LocalePreference,
  OpenMode,
  Preferences,
  ThemeMode,
  TrayClick,
  TranslateTarget,
} from './parse';

export type {
  Density,
  LocalePreference,
  OpenMode,
  Preferences,
  ThemeMode,
  TrayClick,
  TranslateTarget,
};

interface PreferencesStore {
  preferences: Preferences;
  setTheme: (theme: ThemeMode) => void;
  setDensity: (density: Density) => void;
  setCodeWrap: (wrap: boolean) => void;
  setShowCodeLanguage: (show: boolean) => void;
  setHighlightCode: (highlight: boolean) => void;
  setOpenMode: (mode: OpenMode) => void;
  setRefreshUnit: (unit: RefreshUnit) => void;
  setRefreshCount: (count: number) => void;
  setLocale: (locale: LocalePreference) => void;
  setTranslateTarget: (target: TranslateTarget) => void;
  setTranslateReplace: (replace: boolean) => void;
  setArticleSummary: (summary: boolean) => void;
  setSidebarWidth: (width: number) => void;
  setListWidth: (width: number) => void;
  setTrayShowIcon: (show: boolean) => void;
  setTrayShowCount: (show: boolean) => void;
  setTrayShowZero: (show: boolean) => void;
  setTrayClick: (click: TrayClick) => void;
}

function readFromStorage(): Preferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    return parsePreferences(JSON.parse(raw));
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function systemPrefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function apply(preferences: Preferences): void {
  const root = document.documentElement;
  const dark =
    preferences.theme === 'dark' || (preferences.theme === 'system' && systemPrefersDark());

  root.classList.toggle('dark', dark);
  root.classList.toggle('light', !dark);
  root.dataset.density = preferences.density;
  root.lang = documentLanguage(resolveLocale(preferences.locale));
}

function commit(preferences: Preferences): void {
  apply(preferences);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Private mode or quota exhaustion; preferences stay session-only.
  }
}

export const usePreferences = create<PreferencesStore>()((set) => ({
  preferences: readFromStorage(),
  setTheme: (theme) => set((state) => ({ preferences: { ...state.preferences, theme } })),
  setDensity: (density) => set((state) => ({ preferences: { ...state.preferences, density } })),
  setCodeWrap: (codeWrap) => set((state) => ({ preferences: { ...state.preferences, codeWrap } })),
  setShowCodeLanguage: (showCodeLanguage) =>
    set((state) => ({ preferences: { ...state.preferences, showCodeLanguage } })),
  setHighlightCode: (highlightCode) =>
    set((state) => ({ preferences: { ...state.preferences, highlightCode } })),
  setOpenMode: (openMode) => set((state) => ({ preferences: { ...state.preferences, openMode } })),
  setRefreshUnit: (refreshUnit) =>
    set((state) => ({ preferences: { ...state.preferences, refreshUnit } })),
  setRefreshCount: (refreshCount) =>
    set((state) => ({ preferences: { ...state.preferences, refreshCount } })),
  setLocale: (locale) => set((state) => ({ preferences: { ...state.preferences, locale } })),
  setTranslateTarget: (translateTarget) =>
    set((state) => ({ preferences: { ...state.preferences, translateTarget } })),
  setTranslateReplace: (translateReplace) =>
    set((state) => ({ preferences: { ...state.preferences, translateReplace } })),
  setArticleSummary: (articleSummary) =>
    set((state) => ({ preferences: { ...state.preferences, articleSummary } })),
  setSidebarWidth: (sidebarWidth) =>
    set((state) => ({ preferences: { ...state.preferences, sidebarWidth } })),
  setListWidth: (listWidth) =>
    set((state) => ({ preferences: { ...state.preferences, listWidth } })),
  setTrayShowIcon: (trayShowIcon) =>
    set((state) => ({ preferences: { ...state.preferences, trayShowIcon } })),
  setTrayShowCount: (trayShowCount) =>
    set((state) => ({ preferences: { ...state.preferences, trayShowCount } })),
  setTrayShowZero: (trayShowZero) =>
    set((state) => ({ preferences: { ...state.preferences, trayShowZero } })),
  setTrayClick: (trayClick) =>
    set((state) => ({ preferences: { ...state.preferences, trayClick } })),
}));

export function useLocalePreference(): LocalePreference {
  return usePreferences((state) => state.preferences.locale);
}

commit(usePreferences.getState().preferences);

usePreferences.subscribe((state, previous) => {
  if (state.preferences !== previous.preferences) commit(state.preferences);
});

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  const { preferences } = usePreferences.getState();
  if (preferences.theme === 'system') apply(preferences);
});
