import { useCallback } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';

import * as api from '@/shared/api/api';
import { toAppError } from '@/shared/api/ipc';
import { markAllScope } from '@/shared/lib/selection';
import type { Selection } from '@/shared/lib/selection';
import type { AppError } from '@/shared/api/bindings';

interface MarkAllOptions {
  selectionRef: RefObject<Selection>;
  reload: () => Promise<void>;
  setError: Dispatch<SetStateAction<AppError | null>>;
}

interface MarkAllController {
  markAllRead: () => Promise<void>;
  markEverythingRead: () => Promise<void>;
}

// "Mark all read" is scoped to what the list shows; the tray's global action is the
// only path that clears the whole library.
export function useMarkAllRead({
  selectionRef,
  reload,
  setError,
}: MarkAllOptions): MarkAllController {
  const markAllRead = useCallback(async () => {
    try {
      const scope = markAllScope(selectionRef.current);
      // `categoryId` stays null: a group row folds the sidebar, it does not scope
      // the list, so no group is ever the current selection.
      await api.markAllRead(scope.feedId, null, scope.tagIds);
      await reload();
    } catch (cause) {
      setError(toAppError(cause));
    }
  }, [reload, selectionRef, setError]);

  const markEverythingRead = useCallback(async () => {
    try {
      await api.markAllRead(null, null, []);
      await reload();
    } catch (cause) {
      setError(toAppError(cause));
    }
  }, [reload, setError]);

  return { markAllRead, markEverythingRead };
}
