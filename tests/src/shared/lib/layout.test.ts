import { describe, expect, it } from 'vitest';

import {
  SIDEBAR_WIDTH_DEFAULT,
  SIDEBAR_WIDTH_MAX,
  SIDEBAR_WIDTH_MIN,
  clampSidebarWidth,
} from '@/shared/lib/layout';

describe('clampSidebarWidth', () => {
  it('keeps values inside the Folo range untouched', () => {
    expect(clampSidebarWidth(SIDEBAR_WIDTH_MIN)).toBe(SIDEBAR_WIDTH_MIN);
    expect(clampSidebarWidth(SIDEBAR_WIDTH_MAX)).toBe(SIDEBAR_WIDTH_MAX);
    expect(clampSidebarWidth(288)).toBe(288);
  });

  it('clamps out-of-range drags', () => {
    expect(clampSidebarWidth(-500)).toBe(SIDEBAR_WIDTH_MIN);
    expect(clampSidebarWidth(0)).toBe(SIDEBAR_WIDTH_MIN);
    expect(clampSidebarWidth(9999)).toBe(SIDEBAR_WIDTH_MAX);
  });

  it('rounds to whole pixels', () => {
    expect(clampSidebarWidth(288.4)).toBe(288);
    expect(clampSidebarWidth(288.6)).toBe(289);
  });

  it('falls back to the default for non-finite input', () => {
    expect(clampSidebarWidth(Number.NaN)).toBe(SIDEBAR_WIDTH_DEFAULT);
    expect(clampSidebarWidth(Number.POSITIVE_INFINITY)).toBe(SIDEBAR_WIDTH_DEFAULT);
  });
});
