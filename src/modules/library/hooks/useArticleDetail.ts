import { useCallback, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import * as api from '@/shared/api/api';
import { toAppError } from '@/shared/api/ipc';
import type { AppError, ArticleDetail } from '@/shared/api/bindings';

interface ArticleDetailOptions {
  setError: Dispatch<SetStateAction<AppError | null>>;
}

export interface ArticleDetailController {
  selectedId: string | null;
  detail: ArticleDetail | null;
  detailLoading: boolean;
  setDetail: Dispatch<SetStateAction<ArticleDetail | null>>;
  load: (articleId: string) => Promise<ArticleDetail | null>;
  close: () => void;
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

  const load = useCallback(
    async (articleId: string) => {
      if (selectedRef.current === articleId && detailRef.current !== null) return detailRef.current;

      const requestId = ++requestRef.current;
      setSelectedId(articleId);
      setDetail(null);
      setDetailLoading(true);
      try {
        const loaded = await api.getArticle(articleId);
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

  const close = useCallback(() => {
    requestRef.current += 1;
    setSelectedId(null);
    setDetail(null);
    setDetailLoading(false);
  }, []);

  return { selectedId, detail, detailLoading, setDetail, load, close };
}
