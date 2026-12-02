import { useCallback, useEffect, useRef, useState } from 'react';

import * as api from '@/lib/api';
import { toAppError } from '@/lib/ipc';
import type {
  AppError,
  ArticleDetail,
  ArticleRow,
  CategorySummary,
  Counts,
  FeedSummary,
  TagSummary,
} from '@/bindings';
import { sameSelection, type Selection } from '@/lib/selection';
import { useReading } from './useReading';
import { useRefresh } from './useRefresh';
import { useTaxonomy } from './useTaxonomy';
import type { ReadTarget, StarTarget } from './useReading';

const DEFAULT_SELECTION: Selection = { kind: 'view', view: 'unread' };

export interface UseLibrary {
  feeds: FeedSummary[];
  groups: CategorySummary[];
  tags: TagSummary[];
  articles: ArticleRow[];
  counts: Counts | null;
  selection: Selection;
  detail: ArticleDetail | null;
  selectedId: string | null;
  loading: boolean;
  refreshing: boolean;
  error: AppError | null;
  dismissError: () => void;
  feedErrors: Record<string, string>;
  lastSyncedAt: string | null;
  selectView: (selection: Selection) => void;
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => Promise<void>;
  openArticle: (id: string) => Promise<void>;
  closeArticle: () => void;
  toggleRead: (target: ReadTarget) => Promise<void>;
  toggleStar: (target: StarTarget) => Promise<void>;
  refreshAll: () => Promise<void>;
  refreshFeed: (feedId: string) => Promise<void>;
  afterFeedAdded: (result: { feed: FeedSummary }, placement?: api.FeedPlacement) => Promise<void>;
  removeFeed: (feedId: string) => Promise<void>;
  setPaused: (feedId: string, paused: boolean) => Promise<void>;
  createGroup: (name: string) => Promise<CategorySummary | null>;
  renameGroup: (groupId: string, name: string) => Promise<void>;
  removeGroup: (groupId: string) => Promise<void>;
  setFeedGroup: (feedId: string, groupId: string | null) => Promise<void>;
  setFeedTags: (feedId: string, tags: string[]) => Promise<void>;
  renameTag: (tagId: string, name: string) => Promise<void>;
  reorderGroups: (groupIds: string[]) => Promise<void>;
  reorderFeeds: (feedIds: string[]) => Promise<void>;
  reload: () => Promise<void>;
}

export function useLibrary(): UseLibrary {
  const [feeds, setFeeds] = useState<FeedSummary[]>([]);
  const [articles, setArticles] = useState<ArticleRow[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [selection, setSelection] = useState<Selection>(DEFAULT_SELECTION);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ArticleDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const dismissError = useCallback(() => setError(null), []);

  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  const requestRef = useRef(0);

  const loadArticles = useCallback(async (target: Selection, offset = 0): Promise<boolean> => {
    const requestId = ++requestRef.current;
    const result = await api.listArticles(target, offset);
    if (requestId !== requestRef.current) return false;
    setArticles((current) => (offset === 0 ? result.items : [...current, ...result.items]));
    setCounts(result.counts);
    setHasMore(result.items.length === api.PAGE_SIZE);
    return true;
  }, []);

  const reloadRef = useRef<() => Promise<void>>(async () => undefined);
  const reloadForTaxonomy = useCallback(() => reloadRef.current(), []);
  const taxonomy = useTaxonomy({ reload: reloadForTaxonomy, setError });
  const refresh = useRefresh({ reload: reloadForTaxonomy, setError });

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
        setCounts(list.counts);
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
    articles,
    setArticles,
    setCounts,
    setDetail,
    setFeeds,
    setError,
    reload,
  });

  const selectView = useCallback(
    (next: Selection) => {
      if (sameSelection(selectionRef.current, next)) return;

      setSelection(next);
      setSelectedId(null);
      setDetail(null);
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

  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      await loadArticles(selectionRef.current, articles.length);
    } catch (cause) {
      setError(toAppError(cause));
    } finally {
      setLoadingMore(false);
    }
  }, [articles.length, loadArticles, loadingMore, setError]);

  const openArticle = useCallback(
    async (id: string) => {
      setSelectedId(id);
      try {
        const loaded = await api.getArticle(id);
        setDetail(loaded);
        if (!loaded.isRead) {
          await api.setArticleRead(id, true);
          reading.patchRead(id, true);
        }
      } catch (cause) {
        setError(toAppError(cause));
      }
    },
    [reading, setError],
  );

  const closeArticle = useCallback(() => {
    setSelectedId(null);
    setDetail(null);
  }, []);

  const afterFeedAdded: UseLibrary['afterFeedAdded'] = async (result, placement) => {
    await api.placeFeed(result.feed.id, placement).catch((cause: unknown) => {
      setError(toAppError(cause));
    });
    await reload();
    selectView({ kind: 'feed', feedId: result.feed.id });
  };

  const removeFeed = useCallback(
    async (feedId: string) => {
      try {
        await api.removeFeed(feedId);
        setSelection({ kind: 'view', view: 'all' });
        setSelectedId(null);
        setDetail(null);
        await reload();
      } catch (cause) {
        setError(toAppError(cause));
      }
    },
    [reload],
  );

  const setPaused = useCallback(
    async (feedId: string, paused: boolean) => {
      try {
        await api.setFeedPaused(feedId, paused);
        await reload();
      } catch (cause) {
        setError(toAppError(cause));
      }
    },
    [reload],
  );

  return {
    feeds,
    groups: taxonomy.groups,
    tags: taxonomy.tags,
    articles,
    counts,
    selection,
    detail,
    selectedId,
    loading,
    hasMore,
    loadingMore,
    refreshing: refresh.refreshing,
    error,
    dismissError,
    feedErrors: refresh.feedErrors,
    lastSyncedAt,
    selectView,
    loadMore,
    openArticle,
    closeArticle,
    toggleRead: reading.toggleRead,
    toggleStar: reading.toggleStar,
    refreshAll: refresh.refreshAll,
    refreshFeed: refresh.refreshFeed,
    afterFeedAdded,
    removeFeed,
    setPaused,
    createGroup: taxonomy.createGroup,
    renameGroup: taxonomy.renameGroup,
    removeGroup: taxonomy.removeGroup,
    setFeedGroup: taxonomy.setFeedGroup,
    setFeedTags: taxonomy.setFeedTags,
    renameTag: taxonomy.renameTag,
    reorderGroups: taxonomy.reorderGroups,
    reorderFeeds: taxonomy.reorderFeeds,
    reload,
  };
}
