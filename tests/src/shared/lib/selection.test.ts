import { describe, expect, it } from 'vitest';

import { markAllScope, sameSelection, selectionQuery, stepArticleId } from '@/shared/lib/selection';

describe('selectionQuery', () => {
  it('maps the three global views', () => {
    for (const view of ['all', 'unread', 'starred'] as const) {
      expect(selectionQuery({ kind: 'view', view })).toEqual({
        view,
        feedId: null,
        categoryId: null,
        tagIds: [],
        ungrouped: false,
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
      tagIds: [],
    });
  });

  it('forces unread for feed, category and tag selections when the filter is on', () => {
    expect(selectionQuery({ kind: 'feed', feedId: 'f1' }, true)).toMatchObject({
      view: 'unread',
      feedId: 'f1',
    });
    expect(selectionQuery({ kind: 'category', categoryId: 'c1' }, true)).toMatchObject({
      view: 'unread',
      categoryId: 'c1',
    });
    expect(selectionQuery({ kind: 'tags', tagIds: ['t1', 't2'] }, true)).toMatchObject({
      view: 'unread',
      tagIds: ['t1', 't2'],
    });
  });

  it('turns the all view into unread but leaves starred alone', () => {
    expect(selectionQuery({ kind: 'view', view: 'all' }, true).view).toBe('unread');
    expect(selectionQuery({ kind: 'view', view: 'starred' }, true).view).toBe('starred');
  });

  it('maps the uncategorized selection to the ungrouped flag', () => {
    expect(selectionQuery({ kind: 'ungrouped' })).toMatchObject({
      view: 'all',
      ungrouped: true,
      feedId: null,
      categoryId: null,
      tagIds: [],
    });
    expect(selectionQuery({ kind: 'ungrouped' }, true).view).toBe('unread');
  });

  it('compares tag selections as an ordered id set', () => {
    expect(
      sameSelection({ kind: 'tags', tagIds: ['t1', 't2'] }, { kind: 'tags', tagIds: ['t1', 't2'] }),
    ).toBe(true);
    expect(
      sameSelection({ kind: 'tags', tagIds: ['t1'] }, { kind: 'tags', tagIds: ['t1', 't2'] }),
    ).toBe(false);
    expect(
      sameSelection({ kind: 'tags', tagIds: ['t1', 't2'] }, { kind: 'tags', tagIds: ['t2', 't1'] }),
    ).toBe(false);
  });

  it('compares uncategorized selections by kind', () => {
    expect(sameSelection({ kind: 'ungrouped' }, { kind: 'ungrouped' })).toBe(true);
    expect(sameSelection({ kind: 'ungrouped' }, { kind: 'view', view: 'all' })).toBe(false);
  });

  it('maps a category and a tag, never combining both', () => {
    expect(selectionQuery({ kind: 'category', categoryId: 'c1' })).toMatchObject({
      categoryId: 'c1',
      tagIds: [],
      feedId: null,
    });
    expect(selectionQuery({ kind: 'tags', tagIds: ['t1'] })).toMatchObject({
      categoryId: null,
      tagIds: ['t1'],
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

describe('markAllScope', () => {
  it('scopes a feed, group, tag, or the whole library', () => {
    expect(markAllScope({ kind: 'feed', feedId: 'f1' })).toEqual({
      feedId: 'f1',
      categoryId: null,
      tagIds: [],
    });
    expect(markAllScope({ kind: 'category', categoryId: 'c1' })).toEqual({
      feedId: null,
      categoryId: 'c1',
      tagIds: [],
    });
    expect(markAllScope({ kind: 'tags', tagIds: ['t1', 't2'] })).toEqual({
      feedId: null,
      categoryId: null,
      tagIds: ['t1', 't2'],
    });
    expect(markAllScope({ kind: 'view', view: 'all' })).toEqual({
      feedId: null,
      categoryId: null,
      tagIds: [],
    });
    expect(markAllScope({ kind: 'ungrouped' })).toEqual({
      feedId: null,
      categoryId: null,
      tagIds: [],
    });
  });
});
