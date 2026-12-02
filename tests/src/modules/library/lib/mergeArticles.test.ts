import { describe, expect, it } from 'vitest';

import { appendUnique } from '@/modules/library/lib/mergeArticles';
import type { ArticleRow } from '@/shared/api/bindings';

function row(id: string): ArticleRow {
  return {
    id,
    url: null,
    title: id,
    author: null,
    summary: null,
    imageUrl: null,
    siteName: null,
    publishedAt: null,
    firstSeenAt: '2026-12-02T00:00:00.000Z',
    isRead: false,
    isStarred: false,
    feedId: null,
    feedTitle: null,
  };
}

describe('appendUnique', () => {
  it('appends rows that are not already loaded', () => {
    expect(appendUnique([row('a')], [row('b')]).map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('drops rows the shifted offset repeated', () => {
    const merged = appendUnique([row('a'), row('b')], [row('b'), row('c')]);
    expect(merged.map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });

  it('returns the current array when every row is a repeat', () => {
    const current = [row('a')];
    expect(appendUnique(current, [row('a')])).toBe(current);
  });

  it('takes the incoming array as-is when nothing is loaded yet', () => {
    const incoming = [row('a')];
    expect(appendUnique([], incoming)).toBe(incoming);
  });
});
