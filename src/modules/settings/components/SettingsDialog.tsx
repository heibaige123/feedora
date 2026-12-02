import IconBook from '~icons/mingcute/book-6-line';
import IconInfo from '~icons/mingcute/information-line';
import IconPalette from '~icons/mingcute/palette-line';
import IconRefresh from '~icons/mingcute/refresh-1-line';
import IconStorage from '~icons/mingcute/storage-line';
import { useState } from 'react';
import type { ReactElement } from 'react';

import { OverlayScroll } from '@/shared/components/OverlayScroll';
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
import { cn } from '@/shared/lib/utils';
import type {
  Density,
  LocalePreference,
  OpenMode,
  Preferences,
  ThemeMode,
} from '@/shared/stores/preferences';
import type { RefreshUnit } from '@/shared/lib/autoRefresh';
import type { AppInfo, Counts } from '@/shared/api/bindings';
import type { Transfer } from '@/modules/transfer';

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
        className={cn(
          'grid-rows-[auto_auto_minmax(0,1fr)_auto_auto] gap-0 overflow-hidden p-0',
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
            className="grid shrink-0 grid-cols-5 border-b border-border bg-muted/30 px-1 py-2 md:flex md:w-[152px] md:flex-col md:gap-0.5 md:border-r md:border-b-0 md:p-2"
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
            className="min-h-0 min-w-0 md:flex-1"
            contentClassName="px-4 py-4 md:h-[min(66vh,520px)] md:px-5"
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

        <div className="flex flex-col items-stretch gap-2 px-4 py-3 pt-3 md:flex-row md:items-center md:px-5">
          <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-muted-foreground md:truncate">
            {t('settings.footer')}
          </p>
          <Button
            type="button"
            size="sm"
            className="shrink-0 max-md:h-10 md:w-auto"
            onClick={() => onOpenChange(false)}
          >
            {t('common.done')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
