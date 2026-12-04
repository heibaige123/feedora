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
  /** True when the list on screen is the starred view, where unstarring removes a row. */
  starredView: boolean;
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
  const { setArticles, setCounts, setDetail, setFeeds, setError, relist, starredView } = deps;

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
        if (starredView) {
          // Unstarring is what the view filters on: let the query drop the row.
          await relist();
          return;
        }
        // Everywhere else the row stays where it is and only the sidebar's starred
        // count moves. A relist would replace the loaded pages with page one — after
        // "Load more", starring anything used to throw the rest of the list away.
        setCounts((current) =>
          current
            ? { ...current, starred: Math.max(0, current.starred + (next ? 1 : -1)) }
            : current,
        );
      } catch (cause) {
        setError(toAppError(cause));
        write(target.isStarred);
      }
    },
    [relist, setArticles, setCounts, setDetail, setError, starredView],
  );

  return useMemo(
    () => ({ patchRead, toggleRead, toggleStar }),
    [patchRead, toggleRead, toggleStar],
  );
}
