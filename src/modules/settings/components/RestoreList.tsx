import IconDelete from '~icons/mingcute/delete-2-line';
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';

import { CONTROL_WIDTH, Row } from './primitives';
import type { Transfer } from '@/modules/transfer';
import type { BackupEntry, BackupProblem } from '@/shared/api/bindings';
import { storageUsage } from '@/shared/api/api';
import { useI18n } from '@/shared/i18n';
import type { MessageKey } from '@/shared/i18n';
import { formatBytes, formatDateTime } from '@/shared/lib/format';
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
import { Hint } from '@/shared/components/Hint';

/// A code from `backup_list`, not a sentence: `crates/core` reports why a file is
/// unusable and the panel owns the words, so a row never carries English error text.
const PROBLEM_KEY: Record<BackupProblem, MessageKey> = {
  newer: 'settings.data.restore.newer',
  unversioned: 'settings.data.restore.unversioned',
  unreadable: 'settings.data.restore.unreadable',
};

/// Restoring replaces every row in the library, so the pick is a list rather than a
/// dropdown: a snapshot is identified by when it was written, not by a 28-character
/// file name, and a file this build cannot read stays visible with its reason
/// instead of hiding inside a menu.
export function RestoreList({ transfer }: { transfer: Transfer }): ReactElement {
  const { t, locale } = useI18n();
  const [pending, setPending] = useState<BackupEntry | null>(null);
  const [pendingDelete, setPendingDelete] = useState<BackupEntry | null>(null);
  const [usedBytes, setUsedBytes] = useState<number | null>(null);

  useEffect(() => {
    void storageUsage()
      .then((usage) => setUsedBytes(usage.usedBytes))
      .catch(() => undefined);
  }, []);

  const restore = (): void => {
    const entry = pending;
    setPending(null);
    if (entry) void transfer.restore(entry.path);
  };

  const remove = (): void => {
    const entry = pendingDelete;
    setPendingDelete(null);
    if (entry) void transfer.deleteBackup(entry.path);
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Row label={t('settings.data.restore')} />
      {transfer.backups.length === 0 ? (
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {t('settings.data.restore.empty')}
        </p>
      ) : (
        <div className="flex min-w-0 flex-col gap-2.5">
          {transfer.backups.map((entry) =>
            entry.problem === null ? (
              <Row
                key={entry.path}
                label={formatDateTime(entry.createdAt, locale)}
                description={t('settings.data.restore.entry', {
                  feeds: entry.feeds,
                  articles: entry.articles,
                  size: formatBytes(entry.bytes, locale),
                })}
              >
                <div className="flex shrink-0 items-center gap-1">
                  <Hint label={t('settings.data.deleteBackup')}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('settings.data.deleteBackup')}
                      disabled={transfer.busy}
                      onClick={() => setPendingDelete(entry)}
                    >
                      <IconDelete aria-hidden className="size-[15px]" />
                    </Button>
                  </Hint>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className={CONTROL_WIDTH}
                    disabled={transfer.busy}
                    onClick={() => setPending(entry)}
                  >
                    {t('settings.data.restoreAction')}
                  </Button>
                </div>
              </Row>
            ) : (
              <Row
                key={entry.path}
                label={formatDateTime(entry.createdAt, locale)}
                description={t(PROBLEM_KEY[entry.problem])}
              />
            ),
          )}
        </div>
      )}

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.data.restore.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {pending === null
                ? ''
                : t('settings.data.restore.body', {
                    name: pending.name,
                    feeds: pending.feeds,
                    articles: pending.articles,
                    size: formatBytes(pending.bytes, locale),
                    currentSize: formatBytes(usedBytes ?? 0, locale),
                  })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={restore}>
              {t('settings.data.restore.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.data.delete.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete === null
                ? ''
                : t('settings.data.delete.body', {
                    name: pendingDelete.name,
                    size: formatBytes(pendingDelete.bytes, locale),
                  })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={remove}>
              {t('settings.data.delete.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
