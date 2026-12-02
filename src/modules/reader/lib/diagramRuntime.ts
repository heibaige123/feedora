import { renderMermaidSVG } from 'beautiful-mermaid';

import type { DiagramPalette } from './diagrams';

// The generated stylesheet opens with `@import url(https://fonts.googleapis.com…)`.
// A reader is offline-first and the body document runs under `default-src 'none'`,
// so the import is stripped rather than left for the CSP to block.
const REMOTE_IMPORT = /^[ \t]*@import url\('https:\/\/fonts\.googleapis\.com[^\n]*\n?/gm;

// The library quotes the first family and appends `system-ui, sans-serif` itself.
const FONT = 'system-ui';

export function renderDiagram(source: string, palette: DiagramPalette): string {
  const svg = renderMermaidSVG(source, {
    bg: palette.bg,
    fg: palette.fg,
    muted: palette.muted,
    font: FONT,
    transparent: true,
  });
  return svg.replace(REMOTE_IMPORT, '');
}
