# Feedora — mark and icon guidelines

> Compact, one page. The mark is **the feed sign in the app's own materials**: two even ink arcs and one clay
> period, held in a sheet of warm paper. It reads at 16 px, works in one colour, and owns a material instead of
> a hue — which is what keeps it out of the orange-RSS crowd.

## 1. The pieces

| Piece | What it is | Files |
| --- | --- | --- |
| App icon | cream page tile (820/1024) + the mark | `svg/app-icon.svg`, `png/app-icon-1024.png` |
| Symbol | the mark alone, trimmed to its ink box | `svg/mark.svg`, `mark-colour.svg`, `mark-reversed.svg`, `mark-clay.svg` |
| Small cut | arcs 30 % heavier for 16–24 px | `svg/mark-small.svg` |
| Wordmark | geometric monoline **feedora**, drawn as outlines | `svg/wordmark.svg`, `wordmark-reversed.svg` |
| Lockups | horizontal (primary) and stacked | `svg/lockup-*.svg` |
| One colour | everything flattened to a single ink | `svg/*-mono.svg`, `svg/mark.svg` |
| Web set | favicon + apple-touch, linked from `index.html` | `public/` |
| Presentation | the concept round sheet and the 5-slide mockup deck | `board/` |

Rasters no tool reads are not kept: `png/` carries only the 1024 icon master, and each deck is one file.
Everything else re-renders from `svg/`.

Geometry is on a 256 grid (symbol) and a 1024 grid (icon): dot radius `24`, arc stroke `24`, gap `16`, so the
mark's ink box is `128` and the app tile is `820` with a `184` radius. Every arc is a true 90° ring sector —
no bezier approximation, no stroke that needs expanding.

## 2. Clear space

One clear unit = **the diameter of the clay dot**. Keep that much empty space on every side of a lockup or the
symbol; the app icon's own padding (102/1024) already satisfies it. The zone scales with the mark — never a
fixed distance.

## 3. Minimum sizes

| Version | Screen | Print |
| --- | --- | --- |
| Horizontal lockup | 140 px wide | 35 mm wide |
| Stacked lockup | 96 px wide | 24 mm wide |
| Symbol | 24 px (`mark.svg`), 16 px (`mark-small.svg`) | 6 mm |
| App icon | 16 px | 5 mm |

Below 24 px use `mark-small.svg` (or `app-icon`'s own cut): the standard gaps close up into grey mush.

## 4. Colour

| Name | HEX | RGB | CMYK (approx.) | Where |
| --- | --- | --- | --- | --- |
| Clay | `#a55c2b` | 165, 92, 43 | 0 / 44 / 74 / 35 | the period, the only accent |
| Ink | `#1c1b19` | 28, 27, 25 | 4 / 4 / 11 / 89 | arcs, wordmark, tile hairline at 14 % |
| Paper | `#f7f6f3` | 247, 246, 243 | 0 / 1 / 2 / 3 | the app tile |
| Dark ink | `#171614` | 23, 22, 20 | 0 / 4 / 13 / 91 | reversed tile |

CMYK values are a conversion, not a match — have the printer profile them. No Pantone reference is claimed:
match the clay physically at press.

These are the app's own tokens (`src/styles.css`); the brand does not invent a second palette. Clay covers at
most one element per surface — the mark follows the product's One Voice Rule.

**Approved pairs**

- cream tile + ink arcs + clay dot (primary app icon)
- dark ink tile + paper arcs + clay dot (reversed icon, dark docks and READMEs)
- ink on paper, paper on ink (one- and two-colour print)
- one colour: the whole mark in a single ink; the clay dot becomes that ink, never a second spot

Never place the mark on a photograph, a gradient, or a busy pattern without the tile behind it.

## 5. Typography

- **Wordmark**: drawn, not typeset — geometric monoline, x-height 70, ascender 100, stroke 10.5, open `e`
  aperture, single-storey `a`. No font licence is involved, and it must never be re-typed in a font.
- **Product UI**: the system stack from `docs/DESIGN.md` (`-apple-system, … PingFang SC, …`). The logo does not
  impose a webfont, and the app stays offline-identical on first paint.

## 6. Don'ts

Don't stretch, squash, rotate or mirror the mark · don't recolour the arcs or the dot outside the table above ·
don't add shadow, glow, gradient, outline or a second ring · don't rebalance the lockups (the 42-unit gap and the
baseline drop of 4 are fixed) · don't set the name in a font next to the symbol · don't crop the tile's
transparent margin · don't pair the mark with another accent colour.

## 7. Where it is used

- `src-tauri/icons/` — desktop, iOS and Android icon sets, generated with
  `pnpm tauri icon brand/svg/app-icon.svg`. Regenerate, never hand-edit: the icon is 1024 with a 102 transparent
  margin, and the generator derives every size from it.
- `public/` — `favicon.svg`, `favicon.ico` and `apple-touch-icon.png`, all three linked from `index.html`.
  Nothing else is served: the app is not a PWA, so there is no icon-192/512 pair and no manifest.
- `brand/board/` — the round-1 concept sheet (A chosen over B *turned corner* and C *unread page*) and the
  five-slide mockup board.

Questions about usage: open an issue. Masters live in `brand/svg/`; everything else is derived.
