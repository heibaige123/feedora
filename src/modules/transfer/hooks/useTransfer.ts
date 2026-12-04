import { useCallback, useEffect, useState } from 'react';

import { commands, type BackupEntry } from '@/shared/api/bindings';
import * as api from '@/shared/api/api';
import { toAppError } from '@/shared/api/ipc';
import { useI18n } from '@/shared/i18n';

interface UseTransferOptions {
  onDataChanged: () => void;
  onLibraryReplaced: () => void;
}

export interface Transfer {
  busy: boolean;
  notice: string | null;
  error: string | null;
  backups: BackupEntry[];
  /// Bumped after anything that rewrites the backups folder, so the storage
  /// breakdown beside this panel re-reads it instead of describing a list that
  /// has already changed.
  storageRevision: number;
  exportOpml: () => Promise<void>;
  backup: () => Promise<void>;
  importOpmlFile: (file: File) => Promise<void>;
  /** `true` when the library was replaced, so the confirmation can close. */
  restore: (path: string) => Promise<boolean>;
  deleteBackup: (path: string) => Promise<void>;
}

export function useTransfer({ onDataChanged, onLibraryReplaced }: UseTransferOptions): Transfer {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [storageRevision, setStorageRevision] = useState(0);
  const { t } = useI18n();

  const markStorageChanged = useCallback(() => setStorageRevision((revision) => revision + 1), []);

  const loadBackups = useCallback(async () => {
    try {
      setBackups(await commands.backupList());
    } catch (cause) {
      setError(toAppError(cause).userMessage);
    }
  }, []);

  useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  /** `null` = the action needs no sentence, because the panel already shows it. */
  const run = useCallback(
    async (action: () => Promise<string | null>) => {
      setBusy(true);
      setNotice(null);
      setError(null);
      try {
        setNotice(await action());
        markStorageChanged();
      } catch (cause) {
        setError(toAppError(cause).userMessage);
      } finally {
        setBusy(false);
      }
    },
    [markStorageChanged],
  );

  const exportOpml = useCallback(
    () => run(async () => t('settings.transfer.exported', { path: await commands.opmlExport() })),
    [run, t],
  );

  const backup = useCallback(async () => {
    await run(async () => t('settings.transfer.backedUp', { path: await commands.backupCreate() }));
    // A new snapshot becomes a restorable row immediately.
    await loadBackups();
  }, [loadBackups, run, t]);

  const importOpmlFile = useCallback(
    async (file: File) => {
      await run(async () => {
        const summary = await commands.opmlImport(await file.text());
        onDataChanged();
        const params = { imported: summary.imported, groups: summary.groupsCreated };
        return summary.skipped > 0
          ? t('settings.transfer.importedSkipped', { ...params, skipped: summary.skipped })
          : t('settings.transfer.imported', params);
      });
    },
    [onDataChanged, run, t],
  );

  const restore = useCallback(
    async (path: string): Promise<boolean> => {
      setBusy(true);
      setNotice(null);
      setError(null);
      try {
        const outcome = await commands.backupRestore(path);
        // The rows behind the reader are gone now: drop every cached detail before
        // the library refetches, or a stale body could answer for a deleted article.
        onLibraryReplaced();
        setNotice(
          t('settings.transfer.restored', {
            name: outcome.name,
            feeds: outcome.feeds,
            articles: outcome.articles,
            count: outcome.articles,
            safety: outcome.safetyCopy,
          }),
        );
        markStorageChanged();
        await loadBackups();
        return true;
      } catch (cause) {
        setError(toAppError(cause).userMessage);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [loadBackups, markStorageChanged, onLibraryReplaced, t],
  );

  // No sentence for a delete: the row leaving the list is the feedback, and a line
  // left behind under an empty list reads as if the folder still held something.
  const deleteBackup = useCallback(
    async (path: string) => {
      await run(async () => {
        await api.backupDelete(path);
        return null;
      });
      await loadBackups();
    },
    [loadBackups, run],
  );

  return {
    busy,
    notice,
    error,
    backups,
    storageRevision,
    exportOpml,
    backup,
    importOpmlFile,
    restore,
    deleteBackup,
  };
}
