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
  exportOpml: () => Promise<void>;
  backup: () => Promise<void>;
  importOpmlFile: (file: File) => Promise<void>;
}

export function useTransfer({ onDataChanged }: UseTransferOptions): Transfer {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { t } = useI18n();

  const run = useCallback(async (action: () => Promise<string>) => {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      setNotice(await action());
    } catch (cause) {
      setError(toAppError(cause).userMessage);
    } finally {
      setBusy(false);
    }
  }, []);

  const exportOpml = useCallback(
    () => run(async () => t('settings.transfer.exported', { path: await commands.opmlExport() })),
    [run, t],
  );

  const backup = useCallback(
    () => run(async () => t('settings.transfer.backedUp', { path: await commands.backupCreate() })),
    [run, t],
  );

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

  return { busy, notice, error, exportOpml, backup, importOpmlFile };
}
