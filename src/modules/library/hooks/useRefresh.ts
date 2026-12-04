import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import * as api from '@/shared/api/api';
import { events } from '@/shared/api/bindings';
import { toAppError } from '@/shared/api/ipc';
import type { AppError } from '@/shared/api/bindings';

interface UseRefreshOptions {
  reload: () => Promise<void>;
  setError: (error: AppError) => void;
}

interface RefreshActions {
  refreshing: boolean;
  /** Feeds of the run in flight, so a sidebar row can say "this one". */
  refreshingFeeds: string[];
  /** `3/10` while a batch runs; null once every answer is in. */
  progress: { done: number; total: number } | null;
  feedErrors: Record<string, string>;
  refreshAll: () => Promise<void>;
  refreshFeed: (feedId: string) => Promise<void>;
}

export function useRefresh({ reload, setError }: UseRefreshOptions): RefreshActions {
  const [refreshing, setRefreshing] = useState(false);
  const [refreshingFeeds, setRefreshingFeeds] = useState<string[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [feedErrors, setFeedErrors] = useState<Record<string, string>>({});
  // The auto-refresh timer and the button share this call: without the guard a
  // click during a scheduled run fetches every feed twice.
  const running = useRef(false);

  // The counter comes from Rust (`feedora://refresh-progress`), one event per feed
  // start and per feed finish: the run's own concurrency lives there, and a hidden
  // window is not sent anything at all.
  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    void events.feedoraRefreshProgress
      .listen(({ payload }) => {
        setProgress({ done: payload.done, total: payload.total });
        setRefreshingFeeds((current) =>
          payload.running
            ? current.includes(payload.feedId)
              ? current
              : [...current, payload.feedId]
            : current.filter((id) => id !== payload.feedId),
        );
      })
      .then((unlisten) => {
        if (cancelled) unlisten();
        else stop = unlisten;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  // Nothing may keep spinning after the call returned: a cancelled run, an error or a
  // finished one all clear the counter here rather than in each branch.
  const settle = useCallback(() => {
    setRefreshingFeeds([]);
    setProgress(null);
  }, []);

  const refreshAll = useCallback(async () => {
    if (running.current) return;
    running.current = true;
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
      running.current = false;
      setRefreshing(false);
      settle();
    }
  }, [reload, settle, setError]);

  const refreshFeed = useCallback(
    async (feedId: string) => {
      if (running.current) return;
      running.current = true;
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
        running.current = false;
        setRefreshing(false);
        settle();
      }
    },
    [reload, settle, setError],
  );

  return useMemo(
    () => ({
      refreshing,
      refreshingFeeds,
      progress,
      feedErrors,
      refreshAll,
      refreshFeed,
    }),
    [refreshing, refreshingFeeds, progress, feedErrors, refreshAll, refreshFeed],
  );
}
