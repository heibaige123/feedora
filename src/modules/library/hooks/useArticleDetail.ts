import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import * as api from '@/shared/api/api';
import { events } from '@/shared/api/bindings';
import { toAppError } from '@/shared/api/ipc';
import { usePreferences } from '@/shared/stores/preferences';
import { forgetPositions } from '@/shared/stores/reading-position';
import type { AppError, ArticleDetail } from '@/shared/api/bindings';

interface ArticleDetailOptions {
  setError: Dispatch<SetStateAction<AppError | null>>;
}

interface ArticleDetailController {
  selectedId: string | null;
  detail: ArticleDetail | null;
  detailLoading: boolean;
  setDetail: Dispatch<SetStateAction<ArticleDetail | null>>;
  load: (articleId: string) => Promise<ArticleDetail | null>;
  close: () => void;
  /** Drops one cached detail so the next open refetches it. */
  invalidate: (articleId: string) => void;
  /** Recomputes the digest and patches the open detail; cache surgery is ours. */
  regenerate: (articleId: string) => Promise<void>;
  /** Forgets every cached detail and closes the reader: the rows behind them may
   * no longer exist (a backup was restored over the library). */
  reset: () => void;
}

const CACHE_LIMIT = 20;

// The digest is part of the payload, so a detail fetched while summaries were off
// must not be served after the toggle flips: the key carries the preference.
function cacheKey(articleId: string): string {
  return `${articleId}|${usePreferences.getState().preferences.articleSummary ? 'digest' : 'plain'}`;
}

export function useArticleDetail({ setError }: ArticleDetailOptions): ArticleDetailController {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ArticleDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selectedId;
  const detailRef = useRef<ArticleDetail | null>(null);
  detailRef.current = detail;
  const requestRef = useRef(0);
  // Reopening an article from this cache is synchronous: no skeleton, no refetch,
  // so the iframe is never torn down just to read it again.
  const cacheRef = useRef(new Map<string, ArticleDetail>());

  useEffect(() => {
    if (!detail) return;
    const cache = cacheRef.current;
    const key = cacheKey(detail.id);
    cache.delete(key);
    cache.set(key, detail);
    if (cache.size > CACHE_LIMIT) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
  }, [detail]);

  const load = useCallback(
    async (articleId: string) => {
      if (selectedRef.current === articleId && detailRef.current !== null) return detailRef.current;

      const key = cacheKey(articleId);
      const cached = cacheRef.current.get(key);
      if (cached) {
        requestRef.current += 1;
        cacheRef.current.delete(key);
        cacheRef.current.set(key, cached);
        setSelectedId(articleId);
        setDetail(cached);
        setDetailLoading(false);
        return cached;
      }

      const requestId = ++requestRef.current;
      setSelectedId(articleId);
      setDetail(null);
      setDetailLoading(true);
      try {
        const loaded = await api.getArticle(
          articleId,
          usePreferences.getState().preferences.articleSummary,
        );
        if (requestId !== requestRef.current) return null;
        setDetail(loaded);
        return loaded;
      } catch (cause) {
        if (requestId !== requestRef.current) return null;
        setError(toAppError(cause));
        return null;
      } finally {
        if (requestId === requestRef.current) setDetailLoading(false);
      }
    },
    [setError],
  );

  const invalidate = useCallback((articleId: string) => {
    for (const key of cacheRef.current.keys()) {
      if (key.startsWith(`${articleId}|`)) cacheRef.current.delete(key);
    }
  }, []);

  // A body that the feed did not ship arrives after the detail did: the selected
  // article reloads, and the cache forgets every other one so a reopen refetches.
  const refreshBodyRef = useRef<(articleId: string, stored: boolean) => void>(() => undefined);
  refreshBodyRef.current = (articleId, stored) => {
    invalidate(articleId);
    if (selectedRef.current !== articleId) return;
    if (!stored) {
      // The fetch gave up: stop showing that text is still coming.
      setDetail((current) =>
        current && current.id === articleId ? { ...current, bodyPending: false } : current,
      );
      return;
    }
    void api
      .getArticle(articleId, usePreferences.getState().preferences.articleSummary)
      .then((loaded) => {
        if (selectedRef.current !== articleId) return;
        setDetail(loaded);
        setDetailLoading(false);
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    void events.feedoraArticleBody
      .listen((event) => {
        refreshBodyRef.current(event.payload.articleId, event.payload.stored);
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

  const regenerate = useCallback(
    async (articleId: string) => {
      try {
        const digest = await api.regenerateSummary(articleId);
        invalidate(articleId);
        setDetail((current) =>
          current && current.id === articleId ? { ...current, digest } : current,
        );
      } catch (cause) {
        setError(toAppError(cause));
      }
    },
    [invalidate, setError],
  );

  const close = useCallback(() => {
    requestRef.current += 1;
    setSelectedId(null);
    setDetail(null);
    setDetailLoading(false);
  }, []);

  const reset = useCallback(() => {
    cacheRef.current.clear();
    // The places point at articles that may no longer exist (a restore replaced the
    // library), and unlike the details they have no row to validate against.
    forgetPositions();
    close();
  }, [close]);

  return useMemo<ArticleDetailController>(
    () => ({
      selectedId,
      detail,
      detailLoading,
      setDetail,
      load,
      close,
      invalidate,
      regenerate,
      reset,
    }),
    [selectedId, detail, detailLoading, setDetail, load, close, invalidate, regenerate, reset],
  );
}
