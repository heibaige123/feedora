import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import * as api from '@/shared/api/api';
import { toAppError } from '@/shared/api/ipc';
import type { AppError, ArticleRow, Counts, FeedSummary } from '@/shared/api/bindings';
import type { UseLibrary } from '@/modules/library/model/libraryTypes';
import { markAllScope, sameSelection, type Selection } from '@/shared/lib/selection';
import { appendUnique } from '@/modules/library/lib/mergeArticles';
import { useArticleDetail } from './useArticleDetail';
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
  // Rows the server handed out, not rows on screen: a shifted offset must still advance
  // or a duplicate-only page would fetch itself forever.
  const offsetRef = useRef(0);

  const loadArticles = useCallback(async (target: Selection, offset = 0): Promise<boolean> => {
    const requestId = ++requestRef.current;
    const result = await api.listArticles(target, offset, api.PAGE_SIZE, unreadOnlyRef.current);
    if (requestId !== requestRef.current) return false;
    setArticles((current) => (offset === 0 ? result.items : appendUnique(current, result.items)));
    offsetRef.current =
      offset === 0 ? result.items.length : offsetRef.current + result.items.length;
    if (result.counts) setCounts(result.counts);
    setHasMore(result.items.length === api.PAGE_SIZE);
    return true;
  }, []);

  const reloadRef = useRef<() => Promise<void>>(async () => undefined);
  const reloadForTaxonomy = useCallback(() => reloadRef.current(), []);
  const taxonomy = useTaxonomy({ reload: reloadForTaxonomy, setError });
  const refresh = useRefresh({ reload: reloadForTaxonomy, setError });

  const relist = useCallback(async () => {
    await loadArticles(selectionRef.current);
  }, [loadArticles]);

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
      void loadArticles(next)
        .then((applied) => {
          if (applied) setLoading(false);
        })
        .catch((cause: unknown) => {
          setError(toAppError(cause));
          setLoading(false);
        });
    },
    [loadArticles, setError],
  );

  const setUnreadOnly = useCallback(
    (next: boolean) => {
      if (unreadOnlyRef.current === next) return;
      unreadOnlyRef.current = next;
      setUnreadOnlyState(next);
      setLoading(true);
      void loadArticles(selectionRef.current)
        .then((applied) => {
          if (applied) setLoading(false);
        })
        .catch((cause: unknown) => {
          setError(toAppError(cause));
          setLoading(false);
        });
    },
    [loadArticles, setError],
  );

  const markAllRead = useCallback(async () => {
    try {
      if (selectionRef.current.kind === 'ungrouped') {
        await Promise.all(
          feeds
            .filter((feed) => feed.categoryId === null)
            .map((feed) => api.markAllRead(feed.id, null)),
        );
      } else {
        const scope = markAllScope(selectionRef.current);
        await api.markAllRead(scope.feedId, scope.categoryId, scope.tagIds);
      }
      await reload();
    } catch (cause) {
      setError(toAppError(cause));
    }
  }, [feeds, reload, setError]);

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

  const openArticle = useCallback(
    async (id: string) => {
      const loaded = await articleDetail.load(id);
      if (!loaded || loaded.isRead) return;
      await api.setArticleRead(id, true);
      reading.patchRead(id, loaded.feedId, true);
    },
    [articleDetail.load, reading],
  );

  const closeArticle = articleDetail.close;

  const afterFeedAdded: UseLibrary['afterFeedAdded'] = useCallback(
    async (result, placement) => {
      await api.placeFeed(result.feed.id, placement).catch((cause: unknown) => {
        setError(toAppError(cause));
      });
      await reload();
      selectView({ kind: 'feed', feedId: result.feed.id });
    },
    [reload, selectView, setError],
  );

  const removeFeed = useCallback(
    async (feedId: string) => {
      try {
        await api.removeFeed(feedId);
        articleDetail.close();
        setSelection({ kind: 'view', view: 'all' });
        await reload();
      } catch (cause) {
        setError(toAppError(cause));
      }
    },
    [reload],
  );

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
      loadMore,
      openArticle,
      closeArticle,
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
      unreadOnly,
      hasMore,
      loadingMore,
      error,
      lastSyncedAt,
      dismissError,
      selectView,
      setUnreadOnly,
      markAllRead,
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
