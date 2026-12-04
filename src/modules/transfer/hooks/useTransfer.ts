import { save } from '@tauri-apps/plugin-dialog';
import { useCallback, useState } from 'react';

import { commands } from '@/shared/api/bindings';
import { toAppError } from '@/shared/api/ipc';
import { useI18n } from '@/shared/i18n';

interface UseTransferOptions {
  onDataChanged: () => void;
}

export interface Transfer {
  busy: boolean;
  notice: string | null;
  error: string | null;
  /// Bumped after an import rewrites the library, so the storage breakdown beside
  /// this panel re-reads it instead of describing a library that has already changed.
  storageRevision: number;
  exportOpml: () => Promise<void>;
  importOpmlFile: (file: File) => Promise<void>;
}

export function useTransfer({ onDataChanged }: UseTransferOptions): Transfer {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [storageRevision, setStorageRevision] = useState(0);
  const { t } = useI18n();

  const markStorageChanged = useCallback(() => setStorageRevision((revision) => revision + 1), []);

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

  // The export goes where the reader says: the platform save dialog names the file,
  // and Rust writes it (the renderer never picks a path on its own). A cancelled
  // dialog writes nothing and says nothing.
  const exportOpml = useCallback(async () => {
    setError(null);
    setNotice(null);
    let target: string | null;
    try {
      target = await save({
        defaultPath: 'feedora-subscriptions.opml',
        filters: [{ name: 'OPML', extensions: ['opml'] }],
      });
    } catch (cause) {
      setError(toAppError(cause).userMessage);
      return;
    }
    if (target === null) return;

    setBusy(true);
    try {
      await commands.opmlExport(target);
      setNotice(t('settings.transfer.exported', { path: target }));
    } catch (cause) {
      setError(toAppError(cause).userMessage);
    } finally {
      setBusy(false);
    }
  }, [t]);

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

  return { busy, notice, error, storageRevision, exportOpml, importOpmlFile };
}
