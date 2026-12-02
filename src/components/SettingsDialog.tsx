import IconBook from '~icons/mingcute/book-6-line';
import IconInfo from '~icons/mingcute/information-line';
import IconPalette from '~icons/mingcute/palette-line';
import IconRefresh from '~icons/mingcute/refresh-1-line';
import IconStorage from '~icons/mingcute/storage-line';
import { useState } from 'react';
import type { ReactElement } from 'react';

import { OverlayScroll } from '@/components/OverlayScroll';
import { AboutPanel, AppearancePanel, DataPanel, ReadingPanel } from '@/components/settings/panels';
import { RefreshPanel } from '@/components/settings/RefreshPanel';
import { useI18n } from '@/i18n';
import { DialogCloseButton } from '@/components/DialogCloseButton';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import type {
  Density,
  LocalePreference,
  OpenMode,
  Preferences,
  ThemeMode,
} from '@/stores/preferences';
import type { RefreshUnit } from '@/lib/autoRefresh';
import type { AppInfo, Counts } from '@/bindings';
import type { Transfer } from '@/features/useTransfer';

const SECTION_LABEL = {
  appearance: 'settings.nav.appearance',
  reading: 'settings.nav.reading',
  refresh: 'settings.nav.refresh',
  data: 'settings.nav.data',
  about: 'settings.nav.about',
} as const;

type SettingsSection = keyof typeof SECTION_LABEL;

const SECTIONS = [
  { id: 'appearance', icon: IconPalette },
  { id: 'reading', icon: IconBook },
  { id: 'refresh', icon: IconRefresh },
  { id: 'data', icon: IconStorage },
  { id: 'about', icon: IconInfo },
] as const satisfies readonly { id: SettingsSection; icon: unknown }[];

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
  onOpenModeChange: (mode: OpenMode) => void;
  onRefreshUnitChange: (unit: RefreshUnit) => void;
  onRefreshCountChange: (count: number) => void;
  appInfo: AppInfo | null;
  counts: Counts | null;
  feedCount: number;
  transfer: Transfer;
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
  onOpenModeChange,
  onRefreshUnitChange,
  onRefreshCountChange,
  appInfo,
  counts,
  feedCount,
  transfer,
}: SettingsDialogProps): ReactElement {
  const { t } = useI18n();
  const [section, setSection] = useState<SettingsSection>(SECTIONS[0].id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="h-[calc(100dvh-1.5rem)] max-w-[calc(100%-2rem)] grid-rows-[auto_auto_minmax(0,1fr)_auto_auto] gap-0 overflow-hidden p-0 sm:h-auto sm:max-w-[680px] sm:grid-rows-none"
        showCloseButton={false}
      >
        <DialogCloseButton />
        <DialogHeader className="px-4 pt-4 pr-11 pb-3 sm:px-5 sm:pt-5 sm:pr-11">
          <DialogTitle>{t('settings.title')}</DialogTitle>
          <DialogDescription>{t('settings.subtitle')}</DialogDescription>
        </DialogHeader>

        <Separator />

        <div className="flex min-h-0 flex-col sm:flex-row">
          <nav
            aria-label={t('settings.navLabel')}
            className="grid shrink-0 grid-cols-5 border-b border-border bg-muted/30 px-1 py-2 sm:flex sm:w-[152px] sm:flex-col sm:gap-0.5 sm:border-b-0 sm:border-r sm:p-2"
          >
            {SECTIONS.map(({ id, icon: Icon }) => (
              <Button
                key={id}
                type="button"
                variant="ghost"
                aria-current={section === id ? 'page' : undefined}
                onClick={() => setSection(id)}
                className={cn(
                  'settings-nav-row h-auto w-full flex-col gap-1 px-0 py-2 text-[11px] leading-tight font-normal',
                  'sm:flex-row sm:justify-start sm:gap-2 sm:px-2 sm:py-1.5 sm:text-[13px] sm:whitespace-nowrap',
                  section === id && 'bg-accent hover:bg-accent',
                )}
              >
                <Icon aria-hidden className="size-[16px] shrink-0 sm:size-[15px]" />
                <span className="max-w-full truncate tracking-tight sm:tracking-normal">
                  {t(SECTION_LABEL[id])}
                </span>
              </Button>
            ))}
          </nav>

          <OverlayScroll
            className="min-h-0 min-w-0 sm:flex-1"
            contentClassName="px-4 py-4 sm:h-[min(66vh,520px)] sm:px-5"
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
            {section === 'data' ? (
              <DataPanel
                appInfo={appInfo}
                counts={counts}
                feedCount={feedCount}
                transfer={transfer}
              />
            ) : null}
            {section === 'about' ? <AboutPanel appInfo={appInfo} /> : null}
          </OverlayScroll>
        </div>

        <Separator />

        <div className="flex flex-col items-stretch gap-2 px-4 py-3 pt-3 sm:flex-row sm:items-center sm:px-5">
          <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-muted-foreground sm:truncate">
            {t('settings.footer')}
          </p>
          <Button
            type="button"
            size="sm"
            className="max-sm:h-10 shrink-0 sm:w-auto"
            onClick={() => onOpenChange(false)}
          >
            {t('common.done')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
