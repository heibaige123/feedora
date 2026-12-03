import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';

import { Dropdown, Row } from './primitives';
import type { Transfer } from '@/modules/transfer';
import { storageUsage } from '@/shared/api/api';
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

/// Restoring is the one settings action that replaces every row in the library,
/// so it gets its own component: the confirmation has to name the file, say what
/// is inside it, and say what happens to the library it replaces.
export function RestoreRow({ transfer }: { transfer: Transfer }): ReactElement {
  const { t, locale } = useI18n();
  const [chosen, setChosen] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [usedBytes, setUsedBytes] = useState<number | null>(null);

  useEffect(() => {
    void storageUsage()
      .then((usage) => setUsedBytes(usage.usedBytes))
      .catch(() => undefined);
  }, []);

  const entries = transfer.backups;
  const selected = entries.find((entry) => entry.path === chosen) ?? entries[0];

  if (!selected) {
    return (
      <Row label={t('settings.data.restore')} description={t('settings.data.restore.empty')} />
    );
  }

  const description =
    selected.problem ??
    t('settings.data.restore.entry', {
      feeds: selected.feeds,
      articles: selected.articles,
      size: formatBytes(selected.bytes, locale),
    });
  const restorable = selected.problem === null && !transfer.busy;

  const restore = (): void => {
    setConfirmOpen(false);
    void transfer.restore(selected.path).then((done) => {
      if (done) setChosen(null);
    });
  };

  return (
    <>
      <Row label={t('settings.data.restore')} description={description}>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          <Dropdown
            ariaLabel={t('settings.data.restore')}
            options={entries.map((entry) => ({ value: entry.path, label: entry.name }))}
            value={selected.path}
            onChange={setChosen}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-w-28"
            disabled={!restorable}
            onClick={() => setConfirmOpen(true)}
          >
            {t('settings.data.restoreAction')}
          </Button>
        </div>
      </Row>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.data.restore.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.data.restore.body', {
                name: selected.name,
                feeds: selected.feeds,
                articles: selected.articles,
                size: formatBytes(selected.bytes, locale),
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
    </>
  );
}
