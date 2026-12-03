import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import * as api from '@/shared/api/api';
import { toAppError } from '@/shared/api/ipc';
import type { AppError, ArticleRow, Counts, FeedSummary } from '@/shared/api/bindings';
import type { UseLibrary } from '@/modules/library/model/libraryTypes';
import { sameSelection, type Selection } from '@/shared/lib/selection';
import { appendUnique } from '@/modules/library/lib/mergeArticles';
import { useBodyPrefetch } from './useBodyPrefetch';
import { useArticleDetail } from './useArticleDetail';
import { useFeedLifecycle } from './useFeedLifecycle';
import { useMarkAllRead } from './useMarkAllRead';
import { useReading } from './useReading';
import { useRefresh } from './useRefresh';
import { useTaxonomy } from '@/modules/taxonomy';

const DEFAULT_SELECTION: Selection = { kind: 'view', view: 'unread' };

export type { UseLibrary } from '@/modules/library/model/libraryTypes';

export function useLibrary(): UseLibrary {
  const [feeds, setFeeds] = useState<FeedSummary[]>([]);
  const [articles, setArticles] = useState<ArticleRow[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [selection, setSelection] = useState<Selection>(DEFAULT_SELECTION);
  const [loading, setLoading] = useState(true);
  const [listGeneration, setListGeneration] = useState(0);
  const [unreadOnly, setUnreadOnlyState] = useState(false);
  const unreadOnlyRef = useRef(false);

  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const articleDetail = useArticleDetail({ setError });
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const dismissError = useCallback(() => setError(null), []);

  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  const requestRef = useRef(0);
  // Rows the server handed out, not rows on screen: a shifted offset must still advance.
  const offsetRef = useRef(0);

  const loadArticles = useCallback(
    async (target: Selection, offset = 0, onApplied?: () => void): Promise<boolean> => {
      const requestId = ++requestRef.current;
      const result = await api.listArticles(target, offset, api.PAGE_SIZE, unreadOnlyRef.current);
      if (requestId !== requestRef.current) return false;
      const apply = (): void => {
        setArticles((current) =>
          offset === 0 ? result.items : appendUnique(current, result.items),
        );
        if (result.counts) setCounts(result.counts);
        setHasMore(result.items.length === api.PAGE_SIZE);
        if (onApplied) setListGeneration((current) => current + 1);
        onApplied?.();
      };
      // A scope switch replaces the rows the reader is looking at: committing it
      // inside a transition is what lets the list cross-fade instead of snapping.
      if (onApplied) startTransition(apply);
      else apply();
      offsetRef.current =
        offset === 0 ? result.items.length : offsetRef.current + result.items.length;
      return true;
    },
    [],
  );

  const failScope = useCallback((cause: unknown): void => {
    setError(toAppError(cause));
    setLoading(false);
  }, []);

  const reloadRef = useRef<() => Promise<void>>(async () => undefined);
  const reloadForTaxonomy = useCallback(() => reloadRef.current(), []);
  const taxonomy = useTaxonomy({ reload: reloadForTaxonomy, setError });
  const refresh = useRefresh({ reload: reloadForTaxonomy, setError });

  const relist = useCallback(() => loadArticles(selectionRef.current), [loadArticles]);

  const reload = useCallback(async () => {
    try {
      const [nextFeeds] = await Promise.all([
        api.listFeeds(),
        taxonomy.load(),
        loadArticles(selectionRef.current),
      ]);
      setFeeds(nextFeeds);
      setError(null);
      setLastSyncedAt(new Date().toISOString());
    } catch (cause) {
      setError(toAppError(cause));
    }
  }, [loadArticles, taxonomy.load]);

  reloadRef.current = reload;

  useEffect(() => {
    let cancelled = false;

    async function initial(): Promise<void> {
      try {
        const [nextFeeds, , list] = await Promise.all([
          api.listFeeds(),
          taxonomy.load(),
          api.listArticles(DEFAULT_SELECTION),
        ]);
        if (cancelled) return;
        setFeeds(nextFeeds);
        setArticles(list.items);
        offsetRef.current = list.items.length;
        if (list.counts) setCounts(list.counts);
        setHasMore(list.items.length === api.PAGE_SIZE);
        setLastSyncedAt(new Date().toISOString());
      } catch (cause) {
        if (!cancelled) setError(toAppError(cause));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void initial();
    return () => {
      cancelled = true;
    };
  }, [taxonomy.load]);

  const reading = useReading({
    setArticles,
    setCounts,
    setDetail: articleDetail.setDetail,
    setFeeds,
    setError,
    relist,
  });

  const selectView = useCallback(
    (next: Selection) => {
      if (sameSelection(selectionRef.current, next)) return;

      articleDetail.close();
      setSelection(next);
      setLoading(true);
      void loadArticles(next, 0, () => setLoading(false)).catch(failScope);
    },
    [loadArticles, failScope],
  );

  const setUnreadOnly = useCallback(
    (next: boolean) => {
      if (unreadOnlyRef.current === next) return;
      unreadOnlyRef.current = next;
      setUnreadOnlyState(next);
      setLoading(true);
      void loadArticles(selectionRef.current, 0, () => setLoading(false)).catch(failScope);
    },
    [loadArticles, failScope],
  );

  const { markAllRead, markEverythingRead } = useMarkAllRead({
    selectionRef,
    feeds,
    reload,
    setError,
  });

  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      await loadArticles(selectionRef.current, offsetRef.current);
    } catch (cause) {
      setError(toAppError(cause));
    } finally {
      setLoadingMore(false);
    }
  }, [loadArticles, loadingMore, setError]);

  const prefetchBodies = useBodyPrefetch(articles);

  const openArticle = useCallback(
    async (id: string) => {
      const loaded = await articleDetail.load(id);
      if (!loaded) return;
      prefetchBodies(id);
      if (loaded.isRead) return;
      await api.setArticleRead(id, true);
      reading.patchRead(id, loaded.feedId, true);
    },
    [articleDetail.load, prefetchBodies, reading],
  );

  const closeArticle = articleDetail.close;

  const regenerateSummary = useCallback(
    async (articleId: string) => {
      try {
        const digest = await api.regenerateSummary(articleId);
        articleDetail.invalidate(articleId);
        articleDetail.setDetail((current) =>
          current && current.id === articleId ? { ...current, digest } : current,
        );
      } catch (cause) {
        setError(toAppError(cause));
      }
    },
    [articleDetail, setError],
  );

  const { afterFeedAdded, removeFeed } = useFeedLifecycle({
    reload,
    selectView,
    closeArticle,
    setSelection,
    setError,
  });

  return useMemo<UseLibrary>(
    () => ({
      feeds,
      groups: taxonomy.groups,
      tags: taxonomy.tags,
      articles,
      counts,
      selection,
      detail: articleDetail.detail,
      selectedId: articleDetail.selectedId,
      loading,
      detailLoading: articleDetail.detailLoading,
      listGeneration,
      unreadOnly,
      hasMore,
      loadingMore,
      refreshing: refresh.refreshing,
      error,
      dismissError,
      feedErrors: refresh.feedErrors,
      lastSyncedAt,
      selectView,
      setUnreadOnly,
      markAllRead,
      markEverythingRead,
      loadMore,
      openArticle,
      closeArticle,
      regenerateSummary,
      toggleRead: reading.toggleRead,
      toggleStar: reading.toggleStar,
      refreshAll: refresh.refreshAll,
      refreshFeed: refresh.refreshFeed,
      afterFeedAdded,
      removeFeed,
      createGroup: taxonomy.createGroup,
      renameGroup: taxonomy.renameGroup,
      removeGroup: taxonomy.removeGroup,
      setFeedGroup: taxonomy.setFeedGroup,
      setFeedTags: taxonomy.setFeedTags,
      setFeedPlacement: taxonomy.setFeedPlacement,
      renameTag: taxonomy.renameTag,
      reorderGroups: taxonomy.reorderGroups,
      reorderFeeds: taxonomy.reorderFeeds,
      reload,
      // The database was replaced by a restore: drop cached details before the refetch.
      replaceLibrary: () => {
        articleDetail.reset();
        void reload();
      },
    }),
    [
      feeds,
      articles,
      counts,
      selection,
      loading,
      listGeneration,
      unreadOnly,
      hasMore,
      loadingMore,
      error,
      lastSyncedAt,
      dismissError,
      selectView,
      setUnreadOnly,
      markAllRead,
      markEverythingRead,
      loadMore,
      openArticle,
      closeArticle,
      afterFeedAdded,
      removeFeed,
      reload,
      taxonomy,
      refresh,
      reading,
      articleDetail,
    ],
  );
}
