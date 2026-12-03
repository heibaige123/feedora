import { useCallback, useMemo } from 'react';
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
  setArticles: Dispatch<SetStateAction<ArticleRow[]>>;
  setCounts: Dispatch<SetStateAction<Counts | null>>;
  setDetail: Dispatch<SetStateAction<ArticleDetail | null>>;
  setFeeds: Dispatch<SetStateAction<FeedSummary[]>>;
  setError: Dispatch<SetStateAction<AppError | null>>;
  /** Reloads the current rows; `false` when a newer request superseded it. */
  relist: () => Promise<boolean>;
}

export interface StarTarget {
  id: string;
  feedId: string | null;
  isStarred: boolean;
}

export interface ReadTarget {
  id: string;
  feedId: string | null;
  isRead: boolean;
}

interface ReadingActions {
  patchRead: (articleId: string, feedId: string | null, read: boolean) => void;
  toggleRead: (target: ReadTarget) => Promise<void>;
  toggleStar: (target: StarTarget) => Promise<void>;
}

export function useReading(deps: ReadingDeps): ReadingActions {
  const { setArticles, setCounts, setDetail, setFeeds, setError, relist } = deps;

  // `feedId` comes from the row the caller already holds: reading it out of
  // `articles` here would rebuild every action whenever the list changes.
  const patchRead = useCallback(
    (articleId: string, feedId: string | null, read: boolean) => {
      const delta = read ? -1 : 1;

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
    [setArticles, setCounts, setDetail, setFeeds],
  );

  const toggleRead = useCallback(
    async (target: ReadTarget) => {
      const next = !target.isRead;
      patchRead(target.id, target.feedId, next);
      try {
        await api.setArticleRead(target.id, next);
      } catch (cause) {
        setError(toAppError(cause));
        patchRead(target.id, target.feedId, target.isRead);
      }
    },
    [patchRead, setError],
  );

  const toggleStar = useCallback(
    async (target: StarTarget) => {
      const next = !target.isStarred;
      const write = (isStarred: boolean): void => {
        setArticles((rows) =>
          rows.map((row) => (row.id === target.id ? { ...row, isStarred } : row)),
        );
        setDetail((current) =>
          current && current.id === target.id ? { ...current, isStarred } : current,
        );
      };
      write(next);
      try {
        await api.setArticleStarred(target.id, next);
        // Only the article list and its counts can change: a whole library reload
        // (feeds, groups, tags) to flip one boolean is three extra round trips.
        await relist();
      } catch (cause) {
        setError(toAppError(cause));
        write(target.isStarred);
      }
    },
    [relist, setArticles, setDetail, setError],
  );

  return useMemo(
    () => ({ patchRead, toggleRead, toggleStar }),
    [patchRead, toggleRead, toggleStar],
  );
}
