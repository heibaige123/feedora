import { describe, expect, it } from 'vitest';

import { selectionQuery, stepArticleId } from '@/lib/selection';

describe('selectionQuery', () => {
  it('maps the three global views', () => {
    for (const view of ['all', 'unread', 'starred'] as const) {
      expect(selectionQuery({ kind: 'view', view })).toEqual({
        view,
        feedId: null,
        categoryId: null,
        tagId: null,
        limit: null,
        offset: null,
      });
    }
  });

  it('maps a single feed to view=all and keeps the feed id', () => {
    expect(selectionQuery({ kind: 'feed', feedId: 'f1' })).toMatchObject({
      view: 'all',
      feedId: 'f1',
      categoryId: null,
      tagId: null,
    });
  });

  it('maps a category and a tag, never combining both', () => {
    expect(selectionQuery({ kind: 'category', categoryId: 'c1' })).toMatchObject({
      categoryId: 'c1',
      tagId: null,
      feedId: null,
    });
    expect(selectionQuery({ kind: 'tag', tagId: 't1' })).toMatchObject({
      categoryId: null,
      tagId: 't1',
      feedId: null,
    });
  });
});

describe('stepArticleId', () => {
  const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('starts at the head or tail when nothing is selected', () => {
    expect(stepArticleId(rows, null, 1)).toBe('a');
    expect(stepArticleId(rows, null, -1)).toBe('c');
  });

  it('moves one step from the selection', () => {
    expect(stepArticleId(rows, 'a', 1)).toBe('b');
    expect(stepArticleId(rows, 'c', -1)).toBe('b');
  });

  it('stops at both ends instead of wrapping', () => {
    expect(stepArticleId(rows, 'c', 1)).toBeNull();
    expect(stepArticleId(rows, 'a', -1)).toBeNull();
  });

  it('treats a stale selection as "nothing selected"', () => {
    expect(stepArticleId(rows, 'gone', 1)).toBe('a');
    expect(stepArticleId(rows, 'gone', -1)).toBe('c');
  });

  it('returns null for an empty list', () => {
    expect(stepArticleId([], null, 1)).toBeNull();
  });
});
