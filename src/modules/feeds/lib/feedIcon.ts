const PALETTE = [
  '#6d28d9',
  '#0e7490',
  '#047857',
  '#b45309',
  '#b91c1c',
  '#be185d',
  '#4338ca',
  '#0f766e',
] as const;

export function feedInitial(title: string): string {
  const trimmed = title.trim();
  const first = Array.from(trimmed)[0];
  return first === undefined ? '?' : first.toUpperCase();
}

function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const char of text) {
    value ^= char.codePointAt(0) ?? 0;
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d) >>> 0;
  value ^= value >>> 15;
  value = Math.imul(value, 0x846ca68b) >>> 0;
  return (value ^ (value >>> 16)) >>> 0;
}

export function feedIconColor(title: string): string {
  return PALETTE[hash(title.trim()) % PALETTE.length] ?? PALETTE[0];
}
