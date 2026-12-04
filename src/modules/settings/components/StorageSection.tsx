import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';

import { CONTROL_WIDTH, Dropdown, Row, Section } from './primitives';
import { purgeStorage, setStorageLimit, storageUsage } from '@/shared/api/api';
import type { StorageUsage } from '@/shared/api/bindings';
import { toAppError } from '@/shared/api/ipc';
import { useI18n } from '@/shared/i18n';
import { formatBytes } from '@/shared/lib/format';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { Button } from '@/shared/ui/button';

const MEGABYTE = 1024 * 1024;
const PRESET_MEGABYTES = [100, 200, 500, 1024, 2048] as const;
const UNLIMITED = 'unlimited';

const sizeOptions = (
  locale: Parameters<typeof formatBytes>[1],
  unlimited: string,
): { value: string; label: string }[] => [
  ...PRESET_MEGABYTES.map((megabytes) => ({
    value: String(megabytes * MEGABYTE),
    label: formatBytes(megabytes * MEGABYTE, locale),
  })),
  { value: UNLIMITED, label: unlimited },
];

function limitKey(limitBytes: number | null): string {
  return limitBytes === null ? UNLIMITED : String(limitBytes);
}

export function StorageSection({
  starredCount,
  refreshKey,
  onChanged,
}: {
  starredCount: number;
  /// Bumped by the transfer panel whenever the backups folder changed: this
  /// breakdown counts that folder, so it has to re-read it rather than keep
  /// saying "2 backups" beside a list that now says "none".
  refreshKey: number;
  onChanged: () => void;
}): ReactElement {
  const { t, locale } = useI18n();
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    void storageUsage()
      .then(setUsage)
      .catch((cause: unknown) => setError(toAppError(cause).userMessage));
  }, [refreshKey]);

  const current = usage === null ? null : limitKey(usage.limitBytes);
  const options = sizeOptions(locale, t('settings.data.storage.unlimited'));
  // A value set outside the presets still reads as itself instead of silently
  // showing "no limit" because it was not in the list.
  const choices =
    usage !== null && !options.some((option) => option.value === current)
      ? [{ value: String(current), label: formatBytes(usage.limitBytes ?? 0, locale) }, ...options]
      : options;
  const removable = usage === null ? 0 : Math.max(0, usage.articleCount - starredCount);

  const changeLimit = (value: string): void => {
    setError(null);
    setNotice(null);
    void setStorageLimit(value === UNLIMITED ? null : Number(value))
      .then((next) => {
        setUsage(next);
        onChanged();
      })
      .catch((cause: unknown) => setError(toAppError(cause).userMessage));
  };

  const purge = (): void => {
    // `AlertDialogAction` is a plain button here: the owner closes the dialog.
    setConfirmOpen(false);
    setError(null);
    setNotice(null);
    void purgeStorage()
      .then((outcome) => {
        setUsage(outcome.usage);
        setNotice(
          t('settings.data.storage.purged', {
            removed: outcome.removed,
            used: formatBytes(outcome.usage.usedBytes, locale),
            count: outcome.removed,
          }),
        );
        onChanged();
      })
      .catch((cause: unknown) => setError(toAppError(cause).userMessage));
  };

  return (
    <Section title={t('settings.data.storage.title')}>
      <Row
        label={t('settings.data.storage.used')}
        value={
          usage
            ? t('settings.data.storage.value', {
                used: formatBytes(usage.usedBytes, locale),
                limit:
                  usage.limitBytes === null
                    ? t('settings.data.storage.unlimited')
                    : formatBytes(usage.limitBytes, locale),
              })
            : t('common.loading')
        }
      />
      {usage ? (
        <p className="text-[11px] leading-relaxed text-muted-foreground select-text">
          {t('settings.data.storage.breakdown', {
            library: formatBytes(usage.libraryBytes, locale),
            icons: formatBytes(usage.iconsBytes, locale),
            backups: formatBytes(usage.backupsBytes, locale),
            count: usage.backupCount,
          })}
        </p>
      ) : null}
      <Row label={t('settings.data.storage.limit')}>
        {current === null ? (
          <p className="text-xs text-muted-foreground">{t('common.loading')}</p>
        ) : (
          <Dropdown
            ariaLabel={t('settings.data.storage.limit')}
            options={choices}
            value={current}
            onChange={changeLimit}
          />
        )}
      </Row>
      <Row label={t('settings.data.storage.purge')}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={CONTROL_WIDTH}
          disabled={removable === 0}
          onClick={() => setConfirmOpen(true)}
        >
          {t('settings.data.storage.purgeAction')}
        </Button>
      </Row>
      {notice ? (
        <p className="text-[11px] leading-relaxed text-muted-foreground select-text">{notice}</p>
      ) : null}
      {error ? (
        <p className="text-[11px] leading-relaxed text-destructive select-text">{error}</p>
      ) : null}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.data.storage.purgeTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.data.storage.purgeBody', { count: removable, starred: starredCount })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={purge}>
              {t('settings.data.storage.purgeConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  );
}
