import { describe, expect, it } from 'vitest';

import { forgetPositions, positionFor, rememberPosition } from '@/shared/stores/reading-position';

describe('reading position', () => {
  it('prefers the place this session saw over the stored one', () => {
    rememberPosition('a1', 0.4);
    expect(positionFor('a1', 0)).toBe(0.4);
    expect(positionFor('unseen', 0.7)).toBe(0.7);
  });

  it('keeps the latest place for an article', () => {
    rememberPosition('a2', 0.2);
    rememberPosition('a2', 0.9);
    expect(positionFor('a2', 0)).toBe(0.9);
  });

  it('clamps and ignores nonsense', () => {
    rememberPosition('a3', 4);
    rememberPosition('a4', -1);
    rememberPosition('a5', Number.NaN);
    expect(positionFor('a3', 0)).toBe(1);
    expect(positionFor('a4', 0.5)).toBe(0);
    expect(positionFor('a5', 0.5)).toBe(0.5);
  });

  it('forgets everything when the library behind it is gone', () => {
    rememberPosition('a6', 0.3);
    forgetPositions();
    expect(positionFor('a6', 0)).toBe(0);
  });
});
