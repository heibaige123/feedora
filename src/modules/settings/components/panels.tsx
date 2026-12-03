import { useRef, type ReactElement } from 'react';

import { BlockRow, Dropdown, Row, Section, Toggle } from './primitives';
import { RestoreRow } from './RestoreRow';
import { StorageSection } from './StorageSection';
import { Button } from '@/shared/ui/button';
import { useI18n } from '@/shared/i18n';
import type { Transfer } from '@/modules/transfer';
import { formatCount } from '@/shared/lib/format';
import type {
  Density,
  LocalePreference,
  OpenMode,
  Preferences,
  ThemeMode,
} from '@/shared/stores/preferences';
import type { AppInfo, Counts } from '@/shared/api/bindings';

const THEME_VALUES: readonly ThemeMode[] = ['system', 'light', 'dark'];
const DENSITY_VALUES: readonly Density[] = ['comfortable', 'compact'];
const LOCALE_VALUES: readonly LocalePreference[] = ['system', 'zh', 'en'];
const OPEN_MODE_VALUES: readonly OpenMode[] = ['reader', 'browser'];
const LOCALE_LABEL_KEY = {
  system: 'settings.language.system',
  zh: 'settings.language.zh',
  en: 'settings.language.en',
} as const;

export function AppearancePanel({
  preferences,
  onThemeChange,
  onDensityChange,
  onLocaleChange,
}: {
  preferences: Preferences;
  onThemeChange: (theme: ThemeMode) => void;
  onDensityChange: (density: Density) => void;
  onLocaleChange: (locale: LocalePreference) => void;
}): ReactElement {
  const { t } = useI18n();

  return (
    <Section title={t('settings.appearance.title')}>
      <Row label={t('settings.theme')} description={t('settings.theme.hint')}>
        <Dropdown
          ariaLabel={t('settings.theme')}
          options={THEME_VALUES.map((value) => ({ value, label: t(`settings.theme.${value}`) }))}
          value={preferences.theme}
          onChange={onThemeChange}
        />
      </Row>
      <Row label={t('settings.density')} description={t('settings.density.hint')}>
        <Dropdown
          ariaLabel={t('settings.density')}
          options={DENSITY_VALUES.map((value) => ({
            value,
            label: t(`settings.density.${value}`),
          }))}
          value={preferences.density}
          onChange={onDensityChange}
        />
      </Row>
      <Row label={t('settings.language')} description={t('settings.language.hint')}>
        <Dropdown
          ariaLabel={t('settings.language')}
          options={LOCALE_VALUES.map((value) => ({ value, label: t(LOCALE_LABEL_KEY[value]) }))}
          value={preferences.locale}
          onChange={onLocaleChange}
        />
      </Row>
    </Section>
  );
}

export function ReadingPanel({
  preferences,
  onOpenModeChange,
  onCodeWrapChange,
  onShowCodeLanguageChange,
  onHighlightCodeChange,
  onArticleSummaryChange,
}: {
  preferences: Preferences;
  onOpenModeChange: (mode: OpenMode) => void;
  onCodeWrapChange: (wrap: boolean) => void;
  onShowCodeLanguageChange: (show: boolean) => void;
  onHighlightCodeChange: (highlight: boolean) => void;
  onArticleSummaryChange: (summary: boolean) => void;
}): ReactElement {
  const { t } = useI18n();

  return (
    <div className="flex flex-col gap-5">
      <Section title={t('settings.reading.openMode.title')}>
        <Row
          label={t('settings.reading.openMode')}
          description={t('settings.reading.openMode.hint')}
        >
          <Dropdown
            ariaLabel={t('settings.reading.openMode')}
            options={OPEN_MODE_VALUES.map((value) => ({
              value,
              label: t(`settings.reading.openMode.${value}`),
            }))}
            value={preferences.openMode}
            onChange={onOpenModeChange}
          />
        </Row>
      </Section>

      <Section title={t('settings.reading.summary.title')}>
        <Row label={t('settings.reading.summary')} description={t('settings.reading.summary.hint')}>
          <Toggle
            label={t('settings.reading.summary')}
            checked={preferences.articleSummary}
            onChange={onArticleSummaryChange}
          />
        </Row>
      </Section>

      <Section title={t('settings.reading.code.title')}>
        <Row
          label={t('settings.reading.codeWrap')}
          description={t('settings.reading.codeWrap.hint')}
        >
          <Toggle
            label={t('settings.reading.codeWrap')}
            checked={preferences.codeWrap}
            onChange={onCodeWrapChange}
          />
        </Row>
        <Row
          label={t('settings.reading.codeLang')}
          description={t('settings.reading.codeLang.hint')}
        >
          <Toggle
            label={t('settings.reading.codeLang')}
            checked={preferences.showCodeLanguage}
            onChange={onShowCodeLanguageChange}
          />
        </Row>
        <Row
          label={t('settings.reading.highlight')}
          description={t('settings.reading.highlight.hint')}
        >
          <Toggle
            label={t('settings.reading.highlight')}
            checked={preferences.highlightCode}
            onChange={onHighlightCodeChange}
          />
        </Row>
      </Section>
    </div>
  );
}

export function DataPanel({
  appInfo,
  counts,
  feedCount,
  transfer,
  onStorageChanged,
}: {
  appInfo: AppInfo | null;
  counts: Counts | null;
  feedCount: number;
  transfer: Transfer;
  onStorageChanged: () => void;
}): ReactElement {
  const { t } = useI18n();
  const fileInput = useRef<HTMLInputElement>(null);
  const actionWidth = 'min-w-28';

  return (
    <div className="flex flex-col gap-5">
      <Section title={t('settings.data.title')}>
        <Row
          label={t('settings.data.stats')}
          description={t('settings.data.stats.hint')}
          value={t('settings.data.stats.value', {
            feeds: feedCount,
            articles: formatCount(counts?.total ?? 0),
            count: feedCount,
          })}
        />
        <BlockRow label={t('settings.data.dbPath')} hint={t('settings.data.dbPathHint')}>
          <code className="block w-full rounded-md bg-muted/60 px-2 py-1.5 text-[11px] leading-relaxed break-all text-muted-foreground select-all">
            {appInfo?.dbPath ?? t('common.loading')}
          </code>
        </BlockRow>
        <Row
          label={t('settings.data.schema')}
          description={t('settings.data.schema.hint')}
          value={`schema v${appInfo?.schemaVersion ?? '—'}`}
        />
      </Section>

      <StorageSection starredCount={counts?.starred ?? 0} onChanged={onStorageChanged} />

      <Section title={t('settings.data.export.title')}>
        <Row label={t('settings.data.opml')} description={t('settings.data.opml.hint')}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={actionWidth}
            disabled={transfer.busy}
            onClick={() => void transfer.exportOpml()}
          >
            {t('settings.data.opmlExport')}
          </Button>
        </Row>
        <Row label={t('settings.data.opmlImport')} description={t('settings.data.opmlImport.hint')}>
          <input
            ref={fileInput}
            type="file"
            accept=".opml,.xml,text/xml,application/xml"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            disabled={transfer.busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void transfer.importOpmlFile(file);
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={actionWidth}
            disabled={transfer.busy}
            onClick={() => fileInput.current?.click()}
          >
            {t('settings.data.chooseFile')}
          </Button>
        </Row>
        <Row label={t('settings.data.backup')} description={t('settings.data.backup.hint')}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={actionWidth}
            disabled={transfer.busy}
            onClick={() => void transfer.backup()}
          >
            {t('settings.data.backupNow')}
          </Button>
        </Row>
        <RestoreRow transfer={transfer} />
        {transfer.notice ? (
          <p className="text-[11px] leading-relaxed break-all text-muted-foreground select-all">
            {transfer.notice}
          </p>
        ) : null}
        {transfer.error ? (
          <p className="text-[11px] leading-relaxed text-destructive select-text">
            {transfer.error}
          </p>
        ) : null}
      </Section>
    </div>
  );
}

export function AboutPanel({ appInfo }: { appInfo: AppInfo | null }): ReactElement {
  const { t } = useI18n();

  return (
    <Section title={t('settings.about.title')}>
      <Row
        label="Feedora"
        description={`Tauri ${appInfo?.tauriVersion ?? '—'} · ${appInfo?.os ?? ''} ${appInfo?.arch ?? ''}`}
        value={`v${appInfo?.version ?? '—'}`}
      />
      <Row
        label={t('settings.about.privacy')}
        description={t('settings.about.privacy.hint')}
        value={t('settings.about.localOnly')}
      />
    </Section>
  );
}
