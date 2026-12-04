import { useCallback } from 'react';

import * as api from '@/shared/api/api';
import type { ArticleDetail, ArticleRow } from '@/shared/api/bindings';
import { useBodyPrefetch } from './useBodyPrefetch';

interface OpenArticleOptions {
  articles: ArticleRow[];
  /** Loads the detail, from the cache when it is still there. */
  load: (articleId: string) => Promise<ArticleDetail | null>;
  /** Patches the read flag everywhere it is already on screen. */
  patchRead: (articleId: string, feedId: string | null, read: boolean) => void;
}

/**
 * Opening an article is also reading it: the detail comes first, then the read flag
 * (only when the row was still unread), then the rows below are warmed so the next
 * click usually finds its body on disk.
 */
export function useOpenArticle({
  articles,
  load,
  patchRead,
}: OpenArticleOptions): (articleId: string) => Promise<void> {
  const prefetchBodies = useBodyPrefetch(articles);

  return useCallback(
    async (articleId: string) => {
      const loaded = await load(articleId);
      if (!loaded) return;
      prefetchBodies(articleId);
      if (loaded.isRead) return;
      await api.setArticleRead(articleId, true);
      patchRead(articleId, loaded.feedId, true);
    },
    [load, patchRead, prefetchBodies],
  );
}
