import { describe, expect, it } from 'vitest';

import { prefetchTargets } from '@/modules/library/lib/neighbors';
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
    firstSeenAt: '2026-12-03T00:00:00.000Z',
    isRead: false,
    isStarred: false,
    feedId: null,
    feedTitle: null,
  };
}

const rows = ['a', 'b', 'c', 'd', 'e'].map(row);

describe('prefetchTargets', () => {
  it('takes the rows below the selection, where reading goes next', () => {
    expect(prefetchTargets(rows, 'b')).toEqual(['c', 'd']);
  });

  it('stops at the end of the list instead of wrapping', () => {
    expect(prefetchTargets(rows, 'd')).toEqual(['e']);
    expect(prefetchTargets(rows, 'e')).toEqual([]);
  });

  it('takes nothing when the selection is not in the list', () => {
    expect(prefetchTargets(rows, 'gone')).toEqual([]);
    expect(prefetchTargets(rows, null)).toEqual([]);
  });

  it('honours a different lookahead', () => {
    expect(prefetchTargets(rows, 'a', 3)).toEqual(['b', 'c', 'd']);
    expect(prefetchTargets(rows, 'a', 0)).toEqual([]);
  });
});
