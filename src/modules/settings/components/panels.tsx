import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';

import { BlockRow, CONTROL_WIDTH, Dropdown, Row, Section, Toggle } from './primitives';
import { RestoreList } from './RestoreList';
import { StorageSection } from './StorageSection';
import { Button } from '@/shared/ui/button';
import * as api from '@/shared/api/api';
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
      <Row label={t('settings.theme')}>
        <Dropdown
          ariaLabel={t('settings.theme')}
          options={THEME_VALUES.map((value) => ({ value, label: t(`settings.theme.${value}`) }))}
          value={preferences.theme}
          onChange={onThemeChange}
        />
      </Row>
      <Row label={t('settings.density')}>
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
      <Row label={t('settings.language')}>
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
        <Row label={t('settings.reading.openMode')}>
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
        <Row label={t('settings.reading.summary')}>
          <Toggle
            label={t('settings.reading.summary')}
            checked={preferences.articleSummary}
            onChange={onArticleSummaryChange}
          />
        </Row>
      </Section>

      <Section title={t('settings.reading.code.title')}>
        <Row label={t('settings.reading.codeWrap')}>
          <Toggle
            label={t('settings.reading.codeWrap')}
            checked={preferences.codeWrap}
            onChange={onCodeWrapChange}
          />
        </Row>
        <Row label={t('settings.reading.codeLang')}>
          <Toggle
            label={t('settings.reading.codeLang')}
            checked={preferences.showCodeLanguage}
            onChange={onShowCodeLanguageChange}
          />
        </Row>
        <Row label={t('settings.reading.highlight')}>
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
  // Read from Rust rather than remembered: the switch is the only thing that decides
  // whether the loopback API may write, so a stale toggle would misreport it.
  const [agentWrites, setAgentWrites] = useState(false);

  const loadAgentWrites = useCallback(() => {
    void api
      .agentWritesAllowed()
      .then(setAgentWrites)
      .catch(() => setAgentWrites(false));
  }, []);

  useEffect(loadAgentWrites, [loadAgentWrites]);

  const updateAgentWrites = (allowed: boolean): void => {
    void api.setAgentWritesAllowed(allowed).then(setAgentWrites).catch(loadAgentWrites);
  };

  return (
    <div className="flex flex-col gap-5">
      <Section title={t('settings.data.title')}>
        <Row
          label={t('settings.data.stats')}
          value={t('settings.data.stats.value', {
            feeds: feedCount,
            articles: formatCount(counts?.total ?? 0),
            count: feedCount,
          })}
        />
        <BlockRow label={t('settings.data.dbPath')}>
          <code className="block w-full rounded-md bg-muted/60 px-2 py-1.5 text-[11px] leading-relaxed break-all text-muted-foreground select-all">
            {appInfo?.dbPath ?? t('common.loading')}
          </code>
        </BlockRow>
        <Row label={t('settings.data.schema')} value={`schema v${appInfo?.schemaVersion ?? '—'}`} />
      </Section>

      <StorageSection
        starredCount={counts?.starred ?? 0}
        refreshKey={transfer.storageRevision}
        onChanged={onStorageChanged}
      />

      <Section title={t('settings.data.export.title')}>
        <Row label={t('settings.data.opml')}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={CONTROL_WIDTH}
            disabled={transfer.busy}
            onClick={() => void transfer.exportOpml()}
          >
            {t('settings.data.opmlExport')}
          </Button>
        </Row>
        <Row label={t('settings.data.opmlImport')}>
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
            className={CONTROL_WIDTH}
            disabled={transfer.busy}
            onClick={() => fileInput.current?.click()}
          >
            {t('settings.data.chooseFile')}
          </Button>
        </Row>
        <Row label={t('settings.data.backup')}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={CONTROL_WIDTH}
            disabled={transfer.busy}
            onClick={() => void transfer.backup()}
          >
            {t('settings.data.backupNow')}
          </Button>
        </Row>
        <RestoreList transfer={transfer} />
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

      <Section title={t('settings.data.agent.title')}>
        <Row
          label={t('settings.data.agent.writes')}
          description={t('settings.data.agent.writesHint')}
        >
          <Toggle
            label={t('settings.data.agent.writes')}
            checked={agentWrites}
            onChange={updateAgentWrites}
          />
        </Row>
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
      <Row label={t('settings.about.privacy')} value={t('settings.about.localOnly')} />
    </Section>
  );
}
