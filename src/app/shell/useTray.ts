import { useCallback, useEffect, useRef, useState } from 'react';

import * as api from '@/shared/api/api';
import { events } from '@/shared/api/bindings';
import { useI18n } from '@/shared/i18n';
import { detectPlatform, isDesktop } from '@/shared/lib/platform';
import { usePreferences } from '@/shared/stores/preferences';
import type { UseLibrary } from '@/modules/library';

// The tray only exists in the desktop shells; mobile keeps the same preferences but
// never registers a status item.
const DESKTOP = isDesktop(detectPlatform(navigator.userAgent));

export interface TrayMenu {
  confirmOpen: boolean;
  setConfirmOpen: (open: boolean) => void;
  confirmMarkAllRead: () => void;
}

/**
 * Keeps Rust's status item in sync with the persisted preferences and owns the
 * mark-all confirmation the tray asks for. The unread number itself never travels
 * through here: Rust reads it from SQLite.
 */
export function useTray(library: UseLibrary): TrayMenu {
  const { t } = useI18n();
  const preferences = usePreferences((state) => state.preferences);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const { trayShowIcon, trayShowCount, trayShowZero, trayClick } = preferences;
  useEffect(() => {
    if (!DESKTOP) return;
    void api
      .configureTray({
        showIcon: trayShowIcon,
        showUnread: trayShowCount,
        showZero: trayShowZero,
        click: trayClick,
        labels: {
          unread: t('tray.unread'),
          empty: t('tray.empty'),
          open: t('tray.open'),
          refresh: t('tray.refresh'),
          markAllRead: t('tray.markAllRead'),
          quit: t('tray.quit'),
          tooltip: t('tray.tooltip'),
        },
      })
      .catch(() => undefined);
  }, [t, trayShowIcon, trayShowCount, trayShowZero, trayClick]);

  // A request that arrived while the window was being built waits in Rust.
  useEffect(() => {
    if (!DESKTOP) return;
    void api
      .takeTrayMarkAllRead()
      .then((pending) => {
        if (pending) setConfirmOpen(true);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!DESKTOP) return undefined;
    let stop: (() => void) | undefined;
    void events.feedoraTrayMarkAllRead
      .listen(() => setConfirmOpen(true))
      .then((unlisten) => {
        stop = unlisten;
      });
    return () => stop?.();
  }, []);

  // A tray refresh runs in Rust, outside the UI's request; reload from the database.
  const reload = library.reload;
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    if (!DESKTOP) return undefined;
    let stop: (() => void) | undefined;
    void events.feedoraLibraryChanged
      .listen(() => void reloadRef.current())
      .then((unlisten) => {
        stop = unlisten;
      });
    return () => stop?.();
  }, []);

  const confirmMarkAllRead = useCallback(() => {
    setConfirmOpen(false);
    void library.markEverythingRead();
  }, [library.markEverythingRead]);

  return { confirmOpen, setConfirmOpen, confirmMarkAllRead };
}
