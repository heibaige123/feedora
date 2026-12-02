export const SIDEBAR_WIDTH_DEFAULT = 256;
export const SIDEBAR_WIDTH_MIN = 256;
export const SIDEBAR_WIDTH_MAX = 300;

export const LIST_WIDTH_DEFAULT = 380;
export const LIST_WIDTH_MIN = 300;
export const LIST_WIDTH_MAX = 600;

export const READER_MIN_WIDTH = 360;

export const THREE_PANE_MIN_WIDTH = 1080;

export const SIDEBAR_DRAWER_MAX_WIDTH = 767;

export function clampSidebarWidth(value: number): number {
  if (!Number.isFinite(value)) return SIDEBAR_WIDTH_DEFAULT;
  return Math.round(Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, value)));
}

export function listWidthCeiling(viewportWidth: number, sidebarWidth: number): number {
  const available = Math.floor(viewportWidth - sidebarWidth - READER_MIN_WIDTH);
  return Math.max(LIST_WIDTH_MIN, Math.min(LIST_WIDTH_MAX, available));
}

export function clampListWidth(value: number, ceiling = LIST_WIDTH_MAX): number {
  if (!Number.isFinite(value)) return LIST_WIDTH_DEFAULT;
  const max = Math.max(LIST_WIDTH_MIN, Math.min(LIST_WIDTH_MAX, ceiling));
  return Math.round(Math.min(max, Math.max(LIST_WIDTH_MIN, value)));
}
