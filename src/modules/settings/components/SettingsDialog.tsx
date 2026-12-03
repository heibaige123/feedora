import IconBook from '~icons/mingcute/book-6-line';
import IconCopyright from '~icons/mingcute/copyright-line';
import IconInfo from '~icons/mingcute/information-line';
import IconLayoutTop from '~icons/mingcute/layout-top-line';
import IconPalette from '~icons/mingcute/palette-line';
import IconRefresh from '~icons/mingcute/refresh-1-line';
import IconStorage from '~icons/mingcute/storage-line';
import { useState } from 'react';
import type { ReactElement } from 'react';

import { OverlayScroll } from '@/shared/components/OverlayScroll';
import { LicensesPanel } from './LicensesPanel';
import { MenuBarPanel } from './MenuBarPanel';
import { AboutPanel, AppearancePanel, DataPanel, ReadingPanel } from './panels';
import { RefreshPanel } from './RefreshPanel';
import { useI18n } from '@/shared/i18n';
import { DialogCloseButton } from '@/shared/components/DialogCloseButton';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Separator } from '@/shared/ui/separator';
import { detectPlatform, isDesktop } from '@/shared/lib/platform';
import { cn } from '@/shared/lib/utils';
import type {
  Density,
  LocalePreference,
  OpenMode,
  Preferences,
  ThemeMode,
  TrayClick,
} from '@/shared/stores/preferences';
import type { RefreshUnit } from '@/shared/lib/autoRefresh';
import type { AppInfo, Counts } from '@/shared/api/bindings';
import type { Transfer } from '@/modules/transfer';

const SECTION_LABEL = {
  appearance: 'settings.nav.appearance',
  reading: 'settings.nav.reading',
  refresh: 'settings.nav.refresh',
  menuBar: 'settings.nav.menuBar',
  data: 'settings.nav.data',
  about: 'settings.nav.about',
  licenses: 'settings.nav.licenses',
} as const;

type SettingsSection = keyof typeof SECTION_LABEL;

const SECTIONS = [
  { id: 'appearance', icon: IconPalette },
  { id: 'reading', icon: IconBook },
  { id: 'refresh', icon: IconRefresh },
  { id: 'menuBar', icon: IconLayoutTop },
  { id: 'data', icon: IconStorage },
  { id: 'about', icon: IconInfo },
  { id: 'licenses', icon: IconCopyright },
] as const satisfies readonly { id: SettingsSection; icon: unknown }[];

// The status item only exists on desktop; mobile hides the section instead of showing
// switches that could not do anything.
const DESKTOP = isDesktop(detectPlatform(navigator.userAgent));
const VISIBLE_SECTIONS = SECTIONS.filter((section) => DESKTOP || section.id !== 'menuBar');

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preferences: Preferences;
  onThemeChange: (theme: ThemeMode) => void;
  onDensityChange: (density: Density) => void;
  onLocaleChange: (locale: LocalePreference) => void;
  onCodeWrapChange: (wrap: boolean) => void;
  onShowCodeLanguageChange: (show: boolean) => void;
  onHighlightCodeChange: (highlight: boolean) => void;
  onArticleSummaryChange: (summary: boolean) => void;
  onOpenModeChange: (mode: OpenMode) => void;
  onRefreshUnitChange: (unit: RefreshUnit) => void;
  onRefreshCountChange: (count: number) => void;
  onTrayShowIconChange: (show: boolean) => void;
  onTrayShowCountChange: (show: boolean) => void;
  onTrayShowZeroChange: (show: boolean) => void;
  onTrayClickChange: (click: TrayClick) => void;
  appInfo: AppInfo | null;
  counts: Counts | null;
  feedCount: number;
  transfer: Transfer;
  onStorageChanged: () => void;
}

export function SettingsDialog({
  open,
  onOpenChange,
  preferences,
  onThemeChange,
  onDensityChange,
  onLocaleChange,
  onCodeWrapChange,
  onShowCodeLanguageChange,
  onHighlightCodeChange,
  onArticleSummaryChange,
  onOpenModeChange,
  onRefreshUnitChange,
  onRefreshCountChange,
  onTrayShowIconChange,
  onTrayShowCountChange,
  onTrayShowZeroChange,
  onTrayClickChange,
  appInfo,
  counts,
  feedCount,
  transfer,
  onStorageChanged,
}: SettingsDialogProps): ReactElement {
  const { t } = useI18n();
  const [section, setSection] = useState<SettingsSection>(SECTIONS[0].id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'grid-rows-[auto_auto_minmax(0,1fr)] gap-0 overflow-hidden p-0',
          'max-md:inset-0 max-md:h-dvh max-md:max-w-none max-md:translate-0 max-md:rounded-none max-md:ring-0',
          // The upstream `sm:max-w-sm` only loses to a later variant of the same name.
          'sm:max-w-none',
          'md:h-auto md:max-w-[680px] md:grid-rows-none',
        )}
        showCloseButton={false}
      >
        <DialogCloseButton />
        <DialogHeader className="px-4 pt-4 pr-11 pb-3 md:px-5 md:pt-5 md:pr-11">
          <DialogTitle>{t('settings.title')}</DialogTitle>
          <DialogDescription>{t('settings.subtitle')}</DialogDescription>
        </DialogHeader>

        <Separator />

        <div className="flex min-h-0 flex-col md:flex-row">
          <nav
            aria-label={t('settings.navLabel')}
            className="grid shrink-0 grid-cols-6 border-b border-border bg-muted/30 px-1 py-2 md:flex md:w-[152px] md:flex-col md:gap-0.5 md:border-r md:border-b-0 md:p-2"
          >
            {VISIBLE_SECTIONS.map(({ id, icon: Icon }) => (
              <Button
                key={id}
                type="button"
                variant="ghost"
                aria-current={section === id ? 'page' : undefined}
                onClick={() => setSection(id)}
                className={cn(
                  'settings-nav-row h-auto w-full flex-col gap-1 px-0 py-2 text-[11px] leading-tight font-normal',
                  'md:flex-row md:justify-start md:gap-2 md:px-2 md:py-1.5 md:text-[13px] md:whitespace-nowrap',
                  section === id && 'bg-accent hover:bg-accent',
                )}
              >
                <Icon aria-hidden className="size-[16px] shrink-0 md:size-[15px]" />
                <span className="max-w-full truncate tracking-tight md:tracking-normal">
                  {t(SECTION_LABEL[id])}
                </span>
              </Button>
            ))}
          </nav>

          <OverlayScroll
            className="min-h-0 min-w-0 md:h-[min(66vh,520px)] md:flex-1"
            contentClassName="px-4 pt-4 pb-6 md:px-5"
          >
            {section === 'appearance' ? (
              <AppearancePanel
                preferences={preferences}
                onThemeChange={onThemeChange}
                onDensityChange={onDensityChange}
                onLocaleChange={onLocaleChange}
              />
            ) : null}
            {section === 'reading' ? (
              <ReadingPanel
                preferences={preferences}
                onOpenModeChange={onOpenModeChange}
                onCodeWrapChange={onCodeWrapChange}
                onShowCodeLanguageChange={onShowCodeLanguageChange}
                onHighlightCodeChange={onHighlightCodeChange}
                onArticleSummaryChange={onArticleSummaryChange}
              />
            ) : null}
            {section === 'refresh' ? (
              <RefreshPanel
                unit={preferences.refreshUnit}
                count={preferences.refreshCount}
                onUnitChange={onRefreshUnitChange}
                onCountChange={onRefreshCountChange}
              />
            ) : null}
            {section === 'menuBar' ? (
              <MenuBarPanel
                preferences={preferences}
                onShowIconChange={onTrayShowIconChange}
                onShowCountChange={onTrayShowCountChange}
                onShowZeroChange={onTrayShowZeroChange}
                onClickChange={onTrayClickChange}
              />
            ) : null}
            {section === 'data' ? (
              <DataPanel
                appInfo={appInfo}
                counts={counts}
                feedCount={feedCount}
                transfer={transfer}
                onStorageChanged={onStorageChanged}
              />
            ) : null}
            {section === 'about' ? <AboutPanel appInfo={appInfo} /> : null}
            {section === 'licenses' ? <LicensesPanel /> : null}
          </OverlayScroll>
        </div>
      </DialogContent>
    </Dialog>
  );
}
