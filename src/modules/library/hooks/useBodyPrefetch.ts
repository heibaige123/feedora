import { useCallback, useRef } from 'react';

import * as api from '@/shared/api/api';
import type { ArticleRow } from '@/shared/api/bindings';
import { prefetchTargets } from '@/modules/library/lib/neighbors';

/**
 * Warms the bodies of the rows below the one just opened, so the next `j` or click
 * finds the text on disk. Fire and forget: Rust filters what is already stored,
 * backing off, or being fetched, and the window learns the outcome from the
 * `feedora://article-body` event.
 */
export function useBodyPrefetch(rows: ArticleRow[]): (id: string) => void {
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  return useCallback((id: string) => {
    const ahead = prefetchTargets(rowsRef.current, id);
    if (ahead.length > 0) void api.prefetchBodies(ahead).catch(() => undefined);
  }, []);
}
