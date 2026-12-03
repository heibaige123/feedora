import type { ArticleRow } from '@/shared/api/bindings';

/**
 * The ids a reader is likely to open next: the rows just below the selection, which
 * is where j/k and a scroll lead. One row up is already read, so it is not worth a
 * request.
 */
export function prefetchTargets(rows: ArticleRow[], id: string | null, ahead = 2): string[] {
  if (!id) return [];
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) return [];
  return rows
    .slice(index + 1, index + 1 + ahead)
    .map((row) => row.id)
    .filter((next) => next !== id);
}
