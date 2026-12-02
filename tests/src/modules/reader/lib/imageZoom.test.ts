import { describe, expect, it } from 'vitest';

import {
  clampPan,
  DOUBLE_CLICK_ZOOM,
  MAX_ZOOM,
  MIN_ZOOM,
  nextZoom,
  ORIGIN,
  toggleZoom,
  zoomAround,
} from '@/modules/reader/lib/imageZoom';

describe('nextZoom', () => {
  it('zooms in on a negative delta and out on a positive one', () => {
    expect(nextZoom(1, -120)).toBeGreaterThan(1);
    expect(nextZoom(2, 120)).toBeLessThan(2);
  });

  it('clamps to the supported range', () => {
    expect(nextZoom(1, 4000)).toBe(MIN_ZOOM);
    expect(nextZoom(2, -4000)).toBe(MAX_ZOOM);
  });

  it('is symmetric: one notch each way returns to the start', () => {
    expect(nextZoom(nextZoom(1.5, -120), 120)).toBeCloseTo(1.5, 6);
  });
});

describe('toggleZoom', () => {
  it('jumps to the double-click level and back', () => {
    expect(toggleZoom(MIN_ZOOM)).toBe(DOUBLE_CLICK_ZOOM);
    expect(toggleZoom(DOUBLE_CLICK_ZOOM)).toBe(MIN_ZOOM);
  });
});

describe('zoomAround', () => {
  it('keeps the image point under the cursor fixed', () => {
    const anchor = { x: 40, y: 20 };
    const pan = { x: 10, y: -4 };
    const zoom = 2;
    const next = zoomAround(pan, anchor, zoom, 3);
    const imagePoint = { x: (anchor.x - pan.x) / zoom, y: (anchor.y - pan.y) / zoom };
    expect(next.x + imagePoint.x * 3).toBeCloseTo(anchor.x, 6);
    expect(next.y + imagePoint.y * 3).toBeCloseTo(anchor.y, 6);
  });

  it('does nothing when the scale is unchanged', () => {
    expect(zoomAround({ x: 5, y: 6 }, { x: 7, y: 8 }, 2, 2)).toEqual({ x: 5, y: 6 });
  });
});

describe('clampPan', () => {
  const size = { width: 200, height: 100 };
  const range = { x: 80, y: 40 };

  it('pins the pan at rest so no gap shows beside the image', () => {
    expect(clampPan({ x: 30, y: -30 }, MIN_ZOOM, size)).toEqual(ORIGIN);
  });

  it('allows panning across the overflow only', () => {
    expect(clampPan({ x: 500, y: -500 }, 1.8, size)).toEqual({ x: 80, y: -40 });
    expect(clampPan({ x: 20, y: 10 }, 1.8, size)).toEqual({ x: 20, y: 10 });
  });

  it('scales the allowed travel with the zoom level', () => {
    expect(clampPan({ x: range.x, y: range.y }, 1.8, size)).toEqual(range);
    expect(clampPan({ x: 120, y: 60 }, 2, size)).toEqual({ x: 100, y: 50 });
  });
});
