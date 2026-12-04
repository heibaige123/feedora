import { save } from '@tauri-apps/plugin-dialog';
import { useCallback, useState } from 'react';
import { toast } from 'sonner';

import { commands } from '@/shared/api/bindings';
import { toAppError } from '@/shared/api/ipc';
import { useI18n } from '@/shared/i18n';

interface UseTransferOptions {
  onDataChanged: () => void;
}

export interface Transfer {
  busy: boolean;
  /// Bumped after an import rewrites the library, so the storage breakdown beside
  /// this panel re-reads it instead of describing a library that has already changed.
  storageRevision: number;
  exportOpml: () => Promise<void>;
  importOpmlFile: (file: File) => Promise<void>;
}

export function useTransfer({ onDataChanged }: UseTransferOptions): Transfer {
  const [busy, setBusy] = useState(false);
  const [storageRevision, setStorageRevision] = useState(0);
  const { t } = useI18n();

  const markStorageChanged = useCallback(() => setStorageRevision((revision) => revision + 1), []);

  // A toast, not a line under the buttons: the result outlives the dialog, and a
  // failure arrives as `AppError.user_message` — English, as every error is.
  const run = useCallback(
    async (action: () => Promise<string | null>, description?: string) => {
      setBusy(true);
      try {
        const message = await action();
        if (message !== null) toast.success(message, description ? { description } : undefined);
        markStorageChanged();
      } catch (cause) {
        toast.error(toAppError(cause).userMessage);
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
    let target: string | null;
    try {
      target = await save({
        defaultPath: 'feedora-subscriptions.opml',
        filters: [{ name: 'OPML', extensions: ['opml'] }],
      });
    } catch (cause) {
      toast.error(toAppError(cause).userMessage);
      return;
    }
    if (target === null) return;
    const path = target;

    await run(async () => {
      await commands.opmlExport(path);
      return t('settings.transfer.exported');
    }, path);
  }, [run, t]);

  const importOpmlFile = useCallback(
    async (file: File) => {
      await run(async () => {
        const summary = await commands.opmlImport(await file.text());
        onDataChanged();
        const params = { imported: summary.imported, groups: summary.groupsCreated };
        return summary.skipped > 0
          ? t('settings.transfer.importedSkipped', { ...params, skipped: summary.skipped })
          : t('settings.transfer.imported', params);
      }, t('settings.transfer.importedHint'));
    },
    [onDataChanged, run, t],
  );

  return { busy, storageRevision, exportOpml, importOpmlFile };
}
