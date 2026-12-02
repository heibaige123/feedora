export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 5;
export const DOUBLE_CLICK_ZOOM = 2.5;

export const ORIGIN: Point = { x: 0, y: 0 };

function clamp(value: number, min: number, max: number): number {
  // `min + 0` keeps a clamped zero from surfacing as -0 once the pan is compared.
  if (value < min) return min + 0;
  return value > max ? max + 0 : value;
}

// Exponential so one wheel notch scales by the same factor at every level;
// a linear step crawls when zoomed in and overshoots when zoomed out.
export function nextZoom(zoom: number, deltaY: number): number {
  const factor = Math.exp(-deltaY * 0.0015);
  return clamp(zoom * factor, MIN_ZOOM, MAX_ZOOM);
}

export function toggleZoom(zoom: number): number {
  return zoom > MIN_ZOOM ? MIN_ZOOM : DOUBLE_CLICK_ZOOM;
}

// `anchor` is the pointer offset from the image centre: keeping that image
// point under the cursor is what makes the zoom feel anchored to the mouse.
export function zoomAround(pan: Point, anchor: Point, zoom: number, next: number): Point {
  const ratio = next / zoom;
  return {
    x: anchor.x - (anchor.x - pan.x) * ratio,
    y: anchor.y - (anchor.y - pan.y) * ratio,
  };
}

// At zoom z the image is z times its layout box, so the centre can only travel
// half the overflow before a gap would show beside it.
export function clampPan(pan: Point, zoom: number, size: Size): Point {
  const maxX = (size.width * (zoom - 1)) / 2;
  const maxY = (size.height * (zoom - 1)) / 2;
  return { x: clamp(pan.x, -maxX, maxX), y: clamp(pan.y, -maxY, maxY) };
}
