import { describe, expect, it } from 'vitest';

import {
  addTagName,
  findGroupByName,
  sameName,
  tagOptions,
  toggleTagName,
} from '@/features/taxonomy/lib/taxonomy';
import type { CategorySummary, TagSummary } from '@/shared/api/bindings';

const tag = (id: string, name: string): TagSummary => ({ id, name, unread: 0, feedCount: 1 });

const group = (id: string, name: string): CategorySummary => ({
  id,
  name,
  unread: 0,
  feedCount: 0,
});

describe('sameName', () => {
  it('ignores surrounding whitespace and case (same rule as the backend)', () => {
    expect(sameName(' Rust ', 'rust')).toBe(true);
    expect(sameName('Rust', 'Rust')).toBe(true);
    expect(sameName('Rust', 'Go')).toBe(false);
  });
});

describe('findGroupByName', () => {
  const groups = [group('c1', 'Tech'), group('c2', 'Rust')];

  it('treats case and whitespace differences as the same group', () => {
    expect(findGroupByName(groups, ' rust ')?.id).toBe('c2');
  });

  it('does not match empty input (otherwise Enter would drop the feed into the first group)', () => {
    expect(findGroupByName(groups, '   ')).toBeNull();
  });
});

describe('tagOptions', () => {
  it('puts existing tags first and selected-but-unknown names after them', () => {
    expect(tagOptions([tag('t1', 'Rust')], ['Rust', 'Frontend'])).toEqual([
      { name: 'Rust', selected: true },
      { name: 'Frontend', selected: true },
    ]);
  });

  it('does not duplicate selected names that differ only in case', () => {
    expect(tagOptions([tag('t1', 'Rust')], ['rust'])).toEqual([{ name: 'Rust', selected: true }]);
  });

  it('keeps existing tags unselected until chosen', () => {
    expect(tagOptions([tag('t1', 'Rust')], [])).toEqual([{ name: 'Rust', selected: false }]);
  });
});

describe('addTagName', () => {
  it('appends a new name at the end', () => {
    expect(addTagName(['Rust'], 'Frontend')).toEqual(['Rust', 'Frontend']);
  });

  it('trims whitespace and ignores blank input', () => {
    expect(addTagName([], '  Frontend  ')).toEqual(['Frontend']);
    const selected = ['Rust'];
    expect(addTagName(selected, '   ')).toBe(selected);
  });

  it('keeps the existing spelling on a case-insensitive duplicate and reuses the array', () => {
    const selected = ['Rust'];
    expect(addTagName(selected, 'rust')).toBe(selected);
  });
});

describe('toggleTagName', () => {
  it('toggles a selected tag off', () => {
    expect(toggleTagName(['Rust', 'Frontend'], 'rust')).toEqual(['Frontend']);
  });

  it('adds an unselected tag', () => {
    expect(toggleTagName(['Rust'], ' Frontend ')).toEqual(['Rust', 'Frontend']);
  });
});
