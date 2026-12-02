import { useCallback } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import * as api from '@/shared/api/api';
import { toAppError } from '@/shared/api/ipc';
import type {
  AppError,
  ArticleDetail,
  ArticleRow,
  Counts,
  FeedSummary,
} from '@/shared/api/bindings';

interface ReadingDeps {
  articles: ArticleRow[];
  setArticles: Dispatch<SetStateAction<ArticleRow[]>>;
  setCounts: Dispatch<SetStateAction<Counts | null>>;
  setDetail: Dispatch<SetStateAction<ArticleDetail | null>>;
  setFeeds: Dispatch<SetStateAction<FeedSummary[]>>;
  setError: Dispatch<SetStateAction<AppError | null>>;
  reload: () => Promise<void>;
}

export interface StarTarget {
  id: string;
  isStarred: boolean;
}

export interface ReadTarget {
  id: string;
  isRead: boolean;
}

export interface ReadingActions {
  patchRead: (articleId: string, read: boolean) => void;
  toggleRead: (target: ReadTarget) => Promise<void>;
  toggleStar: (target: StarTarget) => Promise<void>;
}

export function useReading(deps: ReadingDeps): ReadingActions {
  const { articles, setArticles, setCounts, setDetail, setFeeds, setError, reload } = deps;

  const patchRead = useCallback(
    (articleId: string, read: boolean) => {
      const delta = read ? -1 : 1;
      const feedId = articles.find((row) => row.id === articleId)?.feedId ?? null;

      setArticles((rows) =>
        rows.map((row) => (row.id === articleId ? { ...row, isRead: read } : row)),
      );
      setCounts((current) =>
        current ? { ...current, unread: Math.max(0, current.unread + delta) } : current,
      );
      setDetail((current) =>
        current && current.id === articleId ? { ...current, isRead: read } : current,
      );
      if (feedId) {
        setFeeds((current) =>
          current.map((feed) =>
            feed.id === feedId ? { ...feed, unread: Math.max(0, feed.unread + delta) } : feed,
          ),
        );
      }
    },
    [articles, setArticles, setCounts, setDetail, setFeeds],
  );

  const toggleRead = useCallback(
    async (target: ReadTarget) => {
      const next = !target.isRead;
      patchRead(target.id, next);
      try {
        await api.setArticleRead(target.id, next);
      } catch (cause) {
        setError(toAppError(cause));
        patchRead(target.id, target.isRead);
      }
    },
    [patchRead, setError],
  );

  const toggleStar = useCallback(
    async (target: StarTarget) => {
      const next = !target.isStarred;
      setArticles((rows) =>
        rows.map((row) => (row.id === target.id ? { ...row, isStarred: next } : row)),
      );
      setDetail((current) =>
        current && current.id === target.id ? { ...current, isStarred: next } : current,
      );
      try {
        await api.setArticleStarred(target.id, next);
        await reload();
      } catch (cause) {
        setError(toAppError(cause));
        setArticles((rows) =>
          rows.map((row) => (row.id === target.id ? { ...row, isStarred: target.isStarred } : row)),
        );
        setDetail((current) =>
          current && current.id === target.id
            ? { ...current, isStarred: target.isStarred }
            : current,
        );
      }
    },
    [reload, setArticles, setDetail, setError],
  );

  return { patchRead, toggleRead, toggleStar };
}
