import { useCallback, useState } from 'react';

import * as api from '@/shared/api/api';
import { toAppError } from '@/shared/api/ipc';
import type { AppError } from '@/shared/api/bindings';

interface UseRefreshOptions {
  reload: () => Promise<void>;
  setError: (error: AppError) => void;
}

export interface RefreshActions {
  refreshing: boolean;
  feedErrors: Record<string, string>;
  refreshAll: () => Promise<void>;
  refreshFeed: (feedId: string) => Promise<void>;
}

export function useRefresh({ reload, setError }: UseRefreshOptions): RefreshActions {
  const [refreshing, setRefreshing] = useState(false);
  const [feedErrors, setFeedErrors] = useState<Record<string, string>>({});

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const results = await api.refreshAll();
      const failures: Record<string, string> = {};
      for (const result of results) {
        if (result.status === 'error' && result.errorMessage) {
          failures[result.feedId] = result.errorMessage;
        }
      }
      setFeedErrors(failures);
      await reload();
    } catch (cause) {
      setError(toAppError(cause));
    } finally {
      setRefreshing(false);
    }
  }, [reload, setError]);

  const refreshFeed = useCallback(
    async (feedId: string) => {
      setRefreshing(true);
      try {
        const result = await api.refreshFeed(feedId);
        setFeedErrors((current) => {
          const next = { ...current };
          if (result.status === 'error' && result.errorMessage) {
            next[feedId] = result.errorMessage;
          } else {
            delete next[feedId];
          }
          return next;
        });
        await reload();
      } catch (cause) {
        setError(toAppError(cause));
      } finally {
        setRefreshing(false);
      }
    },
    [reload, setError],
  );

  return { refreshing, feedErrors, refreshAll, refreshFeed };
}
