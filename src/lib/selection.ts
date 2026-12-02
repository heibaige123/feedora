import type { ArticleQuery } from '@/bindings';

export type Selection =
  | { kind: 'view'; view: 'all' | 'unread' | 'starred' }
  | { kind: 'feed'; feedId: string }
  | { kind: 'category'; categoryId: string }
  | { kind: 'tag'; tagId: string };

export function selectionQuery(selection: Selection): ArticleQuery {
  const base = { feedId: null, categoryId: null, tagId: null, limit: null, offset: null };
  if (selection.kind === 'feed') {
    return { ...base, view: 'all', feedId: selection.feedId };
  }
  if (selection.kind === 'category') {
    return { ...base, view: 'all', categoryId: selection.categoryId };
  }
  if (selection.kind === 'tag') {
    return { ...base, view: 'all', tagId: selection.tagId };
  }
  return { ...base, view: selection.view };
}

export function stepArticleId(
  articles: readonly { id: string }[],
  selectedId: string | null,
  delta: 1 | -1,
): string | null {
  if (articles.length === 0) return null;
  const index =
    selectedId === null ? -1 : articles.findIndex((article) => article.id === selectedId);
  const next = index === -1 ? (delta === 1 ? 0 : articles.length - 1) : index + delta;
  return articles[next]?.id ?? null;
}

export function sameSelection(a: Selection, b: Selection): boolean {
  if (a.kind === 'view') return b.kind === 'view' && b.view === a.view;
  if (a.kind === 'feed') return b.kind === 'feed' && b.feedId === a.feedId;
  if (a.kind === 'category') return b.kind === 'category' && b.categoryId === a.categoryId;
  return b.kind === 'tag' && b.tagId === a.tagId;
}
