import type { ArticleQuery } from '@/shared/api/bindings';

export type Selection =
  | { kind: 'view'; view: 'all' | 'unread' | 'starred' }
  | { kind: 'feed'; feedId: string }
  | { kind: 'tags'; tagIds: string[] };

interface MarkAllScope {
  feedId: string | null;
  tagIds: string[];
}

// A group row is a fold, not a filter: it never becomes a selection, so the two
// group-scoped query fields (`categoryId`, `ungrouped`) exist for the agent API and
// are always empty here.
export function selectionQuery(selection: Selection, unreadOnly = false): ArticleQuery {
  const base = {
    feedId: null,
    categoryId: null,
    tagIds: [],
    ungrouped: false,
    limit: null,
    offset: null,
  };
  const view = unreadOnly ? 'unread' : 'all';
  if (selection.kind === 'feed') {
    return { ...base, view, feedId: selection.feedId };
  }
  if (selection.kind === 'tags') {
    return { ...base, view, tagIds: selection.tagIds };
  }
  // Starred wins over the unread filter: the header hides that toggle in this view, so
  // the only thing a leftover `unreadOnly` could do here is hide starred rows silently.
  if (selection.view === 'starred') {
    return { ...base, view: 'starred' };
  }
  return { ...base, view: selection.view === 'unread' || unreadOnly ? 'unread' : 'all' };
}

export function markAllScope(selection: Selection): MarkAllScope {
  if (selection.kind === 'feed') return { feedId: selection.feedId, tagIds: [] };
  if (selection.kind === 'tags') return { feedId: null, tagIds: selection.tagIds };
  return { feedId: null, tagIds: [] };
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
  if (b.kind !== 'tags' || a.tagIds.length !== b.tagIds.length) return false;
  return a.tagIds.every((id, index) => b.tagIds[index] === id);
}
