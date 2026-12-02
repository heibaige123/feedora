import type { ArticleQuery } from '@/shared/api/bindings';

export type Selection =
  | { kind: 'view'; view: 'all' | 'unread' | 'starred' }
  | { kind: 'feed'; feedId: string }
  | { kind: 'category'; categoryId: string }
  | { kind: 'tag'; tagId: string }
  | { kind: 'ungrouped' };

export interface MarkAllScope {
  feedId: string | null;
  categoryId: string | null;
  tagId: string | null;
}

export function selectionQuery(selection: Selection, unreadOnly = false): ArticleQuery {
  const base = {
    feedId: null,
    categoryId: null,
    tagId: null,
    ungrouped: false,
    limit: null,
    offset: null,
  };
  const view = unreadOnly ? 'unread' : 'all';
  if (selection.kind === 'feed') {
    return { ...base, view, feedId: selection.feedId };
  }
  if (selection.kind === 'category') {
    return { ...base, view, categoryId: selection.categoryId };
  }
  if (selection.kind === 'tag') {
    return { ...base, view, tagId: selection.tagId };
  }
  if (selection.kind === 'ungrouped') {
    return { ...base, view, ungrouped: true };
  }
  if (selection.view === 'starred') {
    return { ...base, view: 'starred' };
  }
  return { ...base, view: selection.view === 'unread' || unreadOnly ? 'unread' : 'all' };
}

export function markAllScope(selection: Selection): MarkAllScope {
  if (selection.kind === 'feed') {
    return { feedId: selection.feedId, categoryId: null, tagId: null };
  }
  if (selection.kind === 'category') {
    return { feedId: null, categoryId: selection.categoryId, tagId: null };
  }
  if (selection.kind === 'tag') {
    return { feedId: null, categoryId: null, tagId: selection.tagId };
  }
  return { feedId: null, categoryId: null, tagId: null };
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
  if (a.kind === 'tag') return b.kind === 'tag' && b.tagId === a.tagId;
  return b.kind === 'ungrouped';
}
