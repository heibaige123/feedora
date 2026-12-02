import type { ArticleRow } from '@/shared/api/bindings';

// Offset pagination is not stable: a refresh that inserts rows at the top shifts the
// window, so page two repeats rows already on screen. Dropping the repeats by id keeps
// the list unique without changing the query.
export function appendUnique(current: ArticleRow[], incoming: ArticleRow[]): ArticleRow[] {
  if (current.length === 0) return incoming;
  const seen = new Set(current.map((row) => row.id));
  const added = incoming.filter((row) => !seen.has(row.id));
  return added.length === 0 ? current : [...current, ...added];
}
