import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import * as api from '@/shared/api/api';
import { toAppError } from '@/shared/api/ipc';
import type { AppError, ArticleRow, Counts, FeedSummary } from '@/shared/api/bindings';
import type { UseLibrary } from '@/modules/library/model/libraryTypes';
import { sameSelection, type Selection } from '@/shared/lib/selection';
import { appendUnique } from '@/modules/library/lib/mergeArticles';
import { useArticleDetail } from './useArticleDetail';
import { useEmptyFeedRefresh } from './useEmptyFeedRefresh';
import { useOpenArticle } from './useOpenArticle';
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
  // Only the first load shows bars; a switch keeps the settled answer, empty or not.
  const [booting, setBooting] = useState(true);
  const [listEmpty, setListEmpty] = useState(false);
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
    async (
      target: Selection,
      offset = 0,
      onApplied?: (stored: number) => void,
    ): Promise<boolean> => {
      const requestId = ++requestRef.current;
      const result = await api.listArticles(target, offset, api.PAGE_SIZE, unreadOnlyRef.current);
      if (requestId !== requestRef.current) return false;
      const apply = (): void => {
        setArticles((current) =>
          offset === 0 ? result.items : appendUnique(current, result.items),
        );
        if (result.counts) setCounts(result.counts);
        setHasMore(result.items.length === api.PAGE_SIZE);
        if (offset === 0) setListEmpty(result.items.length === 0);
        if (onApplied) setListGeneration((current) => current + 1);
        onApplied?.(result.items.length);
      };
      // Committing a scope switch in a transition is what lets the list cross-fade.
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
        setListEmpty(list.items.length === 0);
        setLastSyncedAt(new Date().toISOString());
      } catch (cause) {
        if (!cancelled) setError(toAppError(cause));
      } finally {
        if (!cancelled) {
          setLoading(false);
          setBooting(false);
        }
      }
    }

    void initial();
    return () => {
      cancelled = true;
    };
  }, [taxonomy.load]);

  const refreshIfEmpty = useEmptyFeedRefresh(refresh.refreshFeed);

  const reading = useReading({
    setArticles,
    setCounts,
    setDetail: articleDetail.setDetail,
    setFeeds,
    setError,
    relist,
    starredView: selection.kind === 'view' && selection.view === 'starred',
  });

  const selectView = useCallback(
    (next: Selection) => {
      if (sameSelection(selectionRef.current, next)) {
        // Re-picking the scope on screen is the way back to its first row once the
        // reader is empty; mid-article the same click must not jump.
        if (articleDetail.selectedId === null) {
          void loadArticles(next, 0, () => setLoading(false)).catch(failScope);
        }
        return;
      }

      articleDetail.close();
      setSelection(next);
      setLoading(true);
      void loadArticles(next, 0, (stored) => {
        setLoading(false);
        void refreshIfEmpty(next, stored, unreadOnlyRef.current);
      }).catch(failScope);
    },
    [articleDetail.close, articleDetail.selectedId, loadArticles, failScope, refreshIfEmpty],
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

  const { markAllRead, markEverythingRead } = useMarkAllRead({ selectionRef, reload, setError });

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

  const openArticle = useOpenArticle({
    articles,
    load: articleDetail.load,
    patchRead: reading.patchRead,
  });

  const closeArticle = articleDetail.close;

  const { afterFeedAdded, removeFeed } = useFeedLifecycle({
    reload,
    selectView,
    closeArticle,
    setSelection,
    setFeedPlacement: taxonomy.setFeedPlacement,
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
      booting,
      listEmpty,
      detailLoading: articleDetail.detailLoading,
      listGeneration,
      unreadOnly,
      hasMore,
      loadingMore,
      refreshing: refresh.refreshing,
      refreshingFeeds: refresh.refreshingFeeds,
      refreshProgress: refresh.progress,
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
      regenerateSummary: articleDetail.regenerate,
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
    }),
    [
      feeds,
      articles,
      counts,
      selection,
      loading,
      booting,
      listEmpty,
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
