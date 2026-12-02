---
name: Feedora
description: A quiet local reading room — three columns of warm paper, one clay accent, no noise.
colors:
  # Neutral — light
  warm-paper: "#f7f6f3"
  fresh-sheet: "#ffffff"
  parchment: "#f1eee8"
  ink: "#1c1b19"
  soft-ink: "#66615a"
  rule: "#e4e0d8"
  # Neutral — dark
  warm-paper-dark: "#171614"
  fresh-sheet-dark: "#201f1c"
  parchment-dark: "#2a2824"
  ink-dark: "#ece8e1"
  soft-ink-dark: "#a09a90"
  rule-dark: "#34312c"
  # Primary
  roasted-clay: "#a55c2b"
  roasted-clay-dark: "#d99a63"
  on-clay: "#fffaf5"
  on-clay-dark: "#1b1712"
  clay-soft: "#f4e8dc"
  clay-soft-dark: "#35281f"
  clay-deep: "#8a4a20"
  clay-deep-dark: "#e8b98f"
  # Destructive
  ember: "#b3261e"
  ember-dark: "#f2b8b5"
typography:
  ui-title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.35
  ui-body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  ui-meta:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.4
  ui-action:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.2
  reading-title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif'
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  reading-body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif'
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.8
  code:
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace'
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  full: "999px"
spacing:
  "1": "4px"
  "1-5": "6px"
  "2": "8px"
  "2-5": "10px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
components:
  button-primary:
    backgroundColor: "{colors.roasted-clay}"
    textColor: "{colors.on-clay}"
    typography: "{typography.ui-action}"
    rounded: "{rounded.lg}"
    height: "32px"
    padding: "0 10px"
  button-ghost:
    textColor: "{colors.ink}"
    typography: "{typography.ui-action}"
    rounded: "{rounded.lg}"
    height: "32px"
    padding: "0 10px"
  row-selected:
    backgroundColor: "{colors.clay-soft}"
    textColor: "{colors.ink}"
    typography: "{typography.ui-body}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 8px"
  input:
    backgroundColor: "{colors.warm-paper}"
    textColor: "{colors.ink}"
    typography: "{typography.ui-body}"
    rounded: "{rounded.lg}"
    height: "32px"
    padding: "0 10px"
  dialog:
    backgroundColor: "{colors.fresh-sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.ui-body}"
    rounded: "{rounded.xl}"
    padding: "16px"
  tooltip:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.warm-paper}"
    typography: "{typography.ui-meta}"
    rounded: "{rounded.md}"
    padding: "6px 12px"
  chip:
    textColor: "{colors.soft-ink}"
    typography: "{typography.ui-meta}"
    rounded: "{rounded.full}"
    height: "24px"
    padding: "0 8px"
  top-bar:
    backgroundColor: "{colors.warm-paper}"
    rounded: "{rounded.sm}"
    height: "44px"
    padding: "0 12px"
---

# Design System: Feedora

## Overview

**Creative North Star: "The Quiet Study"**

A warm off-white desk — three columns of the same paper — one clay-brown pen, and nothing else on the
surface. The application is a reading room rather than a feed: the furniture is already in place when you sit
down, the light is dim but even, and no element raises its voice to ask for attention. Every screen is
built from the same three materials — paper, ink, a single clay accent — and every state change happens
by tinting a surface, not by moving, lifting, or glowing. There is one brighter sheet, and it is never a
column: it is what sits *above* the desk — a dialog, a menu. That reservation is what makes those layers
read as in front without a shadow.

The density comes from typography and hairlines, not decoration. Structure is drawn with 1px rules at
very low contrast against the paper; the only filled surfaces are the selected row (a pale clay wash) and
the one primary button on screen. Chrome stays small and grey: 11px meta text, 13px titles, 6px
scrollbars, 44px top bars. Nothing floats — dialogs sit on a dimmed, blurred sheet rather than a shadow,
and there is no gradient, no glass, no icon larger than 20px anywhere in the shell.

This is a low-contrast system on purpose, bounded by an accessibility floor: body text keeps ≥7:1
against its surface and secondary text ≥4.5:1, so "quiet" never means "faint". The reading document
inside the sandboxed iframe is part of the same world — same paper, same ink — but tuned for long-form
Chinese web reading at 1.8 line height, where the app chrome stops entirely.

**Key Characteristics:**

- Warm paper neutral across the whole shell — sidebar, article list, headers, reading column — with the
  brighter sheet reserved for layers above the desk; one clay accent used on ≤10% of any screen.
- Flat at rest: no `box-shadow` anywhere, hairlines and tinted surfaces carry all hierarchy.
- Systematic smallness: 11/13/14px UI type, 32px controls, 6px scrollbars, 44px bars.
- Selection is a wash, never a lift, a border change, or a weight change.
- Two themes, one token contract: light and dark are the same 18 semantic variables with different values.

## Colors

A single warm neutral ramp (paper → ink) plus one clay accent and one ember red for destruction;
saturation is deliberately kept below the level a marketing accent would use.

### Primary

- **Roasted Clay** (`#a55c2b` light / `#d99a63` dark): the only accent. It appears as the fill of a
  primary button, the star icon of a starred article, the 1px line of a focused/hovered splitter, the
  text of an active settings nav item, and the unread-dot vocabulary. It is a *pen*, not a highlighter:
  at 55% lightness it reads as ink-brown at small sizes and never competes with body text.
- **Soft Clay Wash** (`#f4e8dc` light / `#35281f` dark): the selected/hovered surface for rows, article
  rows, and active settings nav. Selection in this system is a wash of the accent, nothing else. On paper
  it is weaker than it was on the old white list column (solid wash = 4.3 ΔL* against `#f7f6f3`, 7.4 ΔL*
  against white), which is why the article-row hover sits at `/70` and not `/60`: at 60% the hover wash
  measures only 2.5 ΔL* against the page — below the sidebar's own `bg-muted` hover and close to invisible.
- **Deep Clay** (`#8a4a20` light / `#e8b98f` dark): readable clay-on-clay, used for the foreground of
  things sitting on the wash (active tag text, `accent-foreground`).
- **On Clay** (`#fffaf5` light / `#1b1712` dark): the text/icon color that rides on a clay fill. It is not
  pure white — it is the same paper with a touch more warmth, so the button feels pressed into the page.

### Neutral

- **Warm Paper** (`#f7f6f3` light / `#171614` dark): the desk. Application background, sidebar, reading
  column background, column headers, and the base for ghost/hover neutrals.
- **Fresh Sheet** (`#ffffff` light / `#201f1c` dark): the sheet. Article list column, dialogs, popovers,
  and select menus. The only surface brighter than the desk in light mode.
- **Parchment** (`#f1eee8` light / `#2a2824` dark): the quiet fill. Secondary buttons, empty-state icon
  discs, settings nav rail background at 30% opacity, hover wash for ghost buttons. On Warm Paper it is a
  2.7 ΔL* step — barely a step — so every parchment disc in the shell carries a 1px Rule to hold its edge,
  and the article list's skeleton bars use Rule at 70% instead (5.2 ΔL*, close to what `bg-muted` measured
  on the old white column).
- **Ink** (`#1c1b19` light / `#ece8e1` dark): primary text, unread article titles, tooltip background.
  A warm near-black, never `#000`.
- **Soft Ink** (`#66615a` light / `#a09a90` dark): meta text, summaries, counts, section labels, read
  article titles, placeholder text. This is the second voice of the whole UI. The light value is tuned
  against the *pale clay wash*, not against white: the previous `#6f6a61` measured 4.72:1 on the wash
  (a selected row) and 5.37:1 on Warm Paper — too close to the floor for the place meta text spends the
  most time. At `#66615a` it holds 5.09:1 on solid `--accent`, 5.39:1 on the wash and 5.68:1 on Warm
  Paper, so the wash stays quiet and the text stays legible.
- **Rule** (`#e4e0d8` light / `#34312c` dark): every 1px line — column dividers, top-bar underline, list
  row separators (at 70% opacity), separators inside the sidebar. Input borders too. Column dividers are
  now the *only* thing separating the three columns in light mode, so they stay full strength while the
  list's row rules stay one step quieter.

### Destructive

- **Ember** (`#b3261e` light / `#f2b8b5` dark): delete confirmation, error banner text and its 10% wash,
  the ring around a feed icon whose last refresh failed. It is a signal, never a theme.

### Named Rules

**The One Voice Rule.** Roasted Clay covers at most ~10% of any screen. One primary button, or one
selected row, or one starred icon — if two clay fills compete in the same viewport, remove one. The
accent's rarity is what makes a 32px button legible as "the" action.

**The Tinted-Selection Rule.** Selection changes background to `{colors.clay-soft}` and nothing else. No
border, no shadow, no font-weight change, no text-color change (except the settings rail, where the label
also turns clay to mark a *page*, not a row). Weight changes reflow the text and make the row jump during
a 150ms transition; borders add a second line to a column that already has one.

**The Two-Theme Contract Rule.** Every semantic variable above exists in both themes with the same role.
A new color is not done until its dark value is chosen: dark mode lifts the accent (`#a55c2b` → `#d99a63`)
and inverts the paper/ink relationship, it never dims the light values.

## Typography

**UI Font:** the platform UI stack — `-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
"Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif` (no webfonts, no serif option)
**Reading Font:** the same stack, minus the CJK display hints, inside the reader document
**Code Font:** `ui-monospace, SFMono-Regular, Menlo, monospace`

**Character:** the type does no performing. There is no display size, no tight tracking on UI text, and
no italic or serif mode: hierarchy is carried by size steps of 1–2px, by weight 400 vs 500, and by the
ink/soft-ink pair. Latin and CJK share one stack, so localized labels sit on the same baseline and
the same rhythm without a fallback jump.

### Hierarchy

- **UI Title** (500, 14px, 1.35): column headers (`All`, feed names in the list header), dialog titles,
  the empty-state line. One per bar — the top bar is the only place 14px appears.
- **Article Title** (500 unread / 400 read, 13px, 1.4): list rows. The only difference between read and
  unread is weight plus ink → soft-ink; no dot, no badge, no color.
- **UI Body** (400, 13px, 1.5): sidebar rows, settings labels, dialog body copy, article summaries when
  they need a step down (summaries actually use 12px).
- **Action** (500, 14px, 1.2): button labels. Never uppercase, never letter-spaced.
- **Meta** (400, 11px, 1.4): timestamps, authors, unread counts, feed counts, section headers in the
  sidebar. Section headers are the one place 11px is uppercased, and only inside settings panels.
- **Reading Title** (700, 26px, 1.35, -0.01em): article `<h1>` inside the reader document, one per page,
  clamped by the 44rem column rather than by any max-width of its own.
- **Reading Body** (400, 16px, 1.8): the article itself. Paragraph spacing is `1.1em`, blockquote gets a
  3px left rule and soft-ink color, images and video are capped at 100% with a 6px radius, tables scroll
  horizontally instead of compressing. Body images use a `zoom-in` cursor and open a full-window
  lightbox (click, backdrop, or Escape closes it), forwarded by the host because the iframe runs no
  scripts.
- **Code** (400, 13px, 1.6): code blocks and the 11px language/copy strip above them. Wrapping is a user
  preference (`pre-wrap` vs horizontal scroll), never a layout decision made for the reader.
- **Inline Code** (400, 0.9em ≈ 14.4px on the 16px body): package names, flags, `json/v2` inside a
  sentence. One step down plus a 5% (dark: 8% white) surface and a 4px radius — the surface is what
  says "this is code". It must not borrow the block size: 13px on a 16px baseline reads as a word that
  shrank. Code blocks stay 13px; the two sizes are separate rules.

### Named Rules

**The No-Display Rule.** Nothing in the application shell is larger than 14px, and nothing in the reading
column is larger than 26px. If a screen feels like it needs a 24px heading, it needs fewer words instead.

**The Tabular Counts Rule.** Every number that can change in place — unread counts, feed counts, word
counts, timestamps — is `tabular-nums`, so the row does not twitch when a 9 becomes a 10.

**The Unstacked-Stack Rule.** There are no webfonts. Offline-first means the first frame must render
identically on a plane, so the system font stack is a hard constraint, not a performance note.

## Layout

Three columns laid out by `react-resizable-panels` (`Group` / `Panel` / `Separator`). The numbers
themselves live in one place, `src/shared/lib/layout.ts`; preferences store pixels, and the group converts them
to percentages once at mount and back on release.

- **Columns.** Sidebar 256px by default, draggable 256–300px (it can only grow; Folo's geometry). The
  article list is 380px by default, draggable 300–600px. At ≥1080px the reading column takes `1fr`
  (and never less than 360px, which is the list's effective ceiling); between 768 and 1079px there is
  no reader column, so the list owns the elastic span (measured 512→744px) and the reader becomes a
  full-window overlay. The reading column is the only part that absorbs width once all three columns
  exist.
- **Splitters.** One `Separator` per seam — sidebar|list and list|reader, both only in the three-column
  state. Each is the 1px line itself (a negative margin keeps its net flex width at zero, so the panel
  widths still sum to the window), carries `role="separator"`, and resets to the default on double-click.
  The library's arrow keys move by 5% (the whole sidebar range is 44px), so `ColumnSeparator` intercepts
  them first for 8px / Shift 32px / Home / End. Drags commit on pointer-up, and only for the seam being
  dragged: growing the sidebar forces the list narrower, but that forced size must not overwrite the
  width the user chose for the list. The list's ceiling is `/window width − sidebar − 360/`, clamped at
  render time, so shrinking the window narrows the list without losing the stored width.
- **Breakpoints.** `<768px`: one column, sidebar becomes a drawer, list is full width. `768–1079px`: two
  columns (sidebar + list), the reader is a fixed overlay that takes the whole window when an article is
  selected and has a back button. `≥1080px`: all three columns, splitter visible, reader static.
  These are JS decisions (`useViewportWidth`), not CSS media queries: `Group` only accepts
  `Panel`/`Separator` children, so the drawer and overlay states must actually omit a column. The
  `SIDEBAR_DRAWER_MAX_WIDTH` / `THREE_PANE_MIN_WIDTH` constants are shared with the one remaining
  `min-[1080px]:` rule in `ReaderColumn`.
- **Top bars.** All three columns carry a 44px (`h-11`) header with a bottom hairline, and every column
  must have one in every state — including the empty reader. They are the window's only drag surface on
  macOS (no system title bar), so an empty state without a bar makes that whole region undraggable.
  The list bar shows the selected feed's 20px avatar and name, then three 28px ghost actions:
  refresh this feed, unread only (`aria-pressed`), and mark all read. The actions are scoped to the
  current selection; the refresh action only exists in the feed view.
- **Traffic-light inset.** On macOS the leftmost bar takes 88px of left padding (`.titlebar-inset`) to
  clear the 18–78pt traffic lights; other platforms take 12px. Bars that are not against the window's
  left edge reset to 12px at their breakpoint.
- **Reading column.** 44rem max-width, centered, `28px 32px 96px` padding — measured at 17px body size,
  that is ~43 CJK or ~89 Latin characters per line. The column does not widen with the window; extra
  width becomes margin.
- **Reading progress.** A 2px clay bar across the reader's top edge fills with the body document's scroll
  ratio; it is `aria-hidden` and `pointer-events-none` so the header stays a drag region. A 48px rail floats
  over the right margin: a 16px ring plus the percentage at the top, then one 24px row per body heading
  (never the article title). The active row's dash grows to 16px of clay, the rest stay 10px of soft ink at
  70% (3:1 on paper) and lift on hover. 24px rows are the WCAG 2.5.8 target floor; when they overflow the
  pane the rail scrolls, and wheel events over it are forwarded to the body at the list's scroll bounds, so
  a pointer parked at the right edge still scrolls the article. Section names are a hover/focus pill, never
  persistent: at any realistic pane width a standing label would sit on the text. Clicking a row scrolls
  the section 12px below the top (smooth, respecting reduced motion).
- **Spacing rhythm.** 4px base. Sidebar nav rows use `px-2 py-1.5` (8/6px); article rows use
  `px-4 pt-2.5 pb-3` (16/10/12px); panel padding is 16–20px; gaps inside a row are 8px, between rows 0.
- **Density.** Two modes, persisted as `<html data-density>`. Comfortable rows use `pt-2.5 pb-3` (≈85px with
  a one-line title); compact trims that padding to `6/8px`, 8px shorter per row. Density compresses *rows only* — panels,
  sidebars, and the reading column keep their geometry, because density answers "how many headlines fit
  in one glance", not "make everything smaller".
- **Scrolling.** The page itself never scrolls (`overflow: hidden`); each column owns its scroll. Primary
  scroll areas use the overlay scrollbar (6px thumb floating over content, appears on pointer entry); the
  reading iframe and library-rendered menus use the 6px native bar with the same geometry.
- **The one re-forming surface.** The settings dialog is the only place the *structure* changes with width
  instead of the metrics: below 640px its 152px rail becomes a five-column strip under the title (icon over
  an 11px label, ~49px cells), the card takes the viewport height minus 24px, and the content column — not
  the card — owns the scroll; at ≥640px it is the rail plus a fixed `min(66vh, 520px)` content area.

- **The measured-palette rule.** Syntax colors are chosen by contrast, not by taste: every token in the
  reading document's code blocks keeps ≥4.5:1 against the code surface (`#eae9e7` light). The Atom One
  Light defaults fail badly on warm paper — comment 2.12:1, string 2.64:1, title 3.34:1 — so the light set
  is re-derived (`#63636a`, `#3a7339`, `#2f5cc0`, `#8a5f00`, `#046b94`, `#7d5500`) and the dark comment is
  lifted to `#9aa0ab`. Hues stay in the same families; only the lightness moves.
- **The visible-focus rule.** Every focusable element shows a ring on `:focus-visible`. A background wash
  alone (1.07:1 against paper) is not a focus indicator; list rows use a 2px inset `ring-ring` on top of
  the wash.
- **The reserved-slot rule.** A control that is only *sometimes* meaningful (Mark as unread when the article is
  read, preview/open when the article has no URL) keeps its box and hides with `visibility: hidden`. Removing it from layout shifts every sibling by one slot, and the user has to
  re-find buttons after every state change. `invisible` also drops it from the tab order and the
  accessibility tree, which is exactly right for "not applicable here".

## Elevation & Depth

This system is flat and stays flat: there is no `box-shadow` token. Depth is expressed by **surface
brightness plus a 1px ring**, never by a drop shadow. A dialog is `bg-popover` over a scrim of
`bg-black/10` with `backdrop-blur-xs`; its edge is `ring-1 ring-foreground/10`, which reads as a hairline
of ink rather than a cast shadow. Tooltips invert instead of lifting (`bg-foreground` / `text-background`).
The article list, the sidebar, and the reading column sit directly on the page with a single hairline
between them (`border-r` / `border-l` at 1px, one owner per edge so two columns never sum to 2px). **Only in
the three-column layout**: below 1080px the reading column is an overlay, so it draws no divider at all;
the drawer likewise adds no border because the sidebar already owns its 1px right rule.

Tonal layering, in order: Warm Paper (page, and every column on it) → Fresh Sheet (only the layers above
it: dialog, popover, menu) → Parchment (quiet fill or disc, usually with a 1px Rule because the value step
alone is 2.7 ΔL*) → Soft Clay Wash (hover, selected). Every step is a value shift of the same warm neutral
ramp, which is why nothing needs a shadow to separate.

### Named Rules

**The No-Shadow Rule.** No `box-shadow` on any surface, at rest or on hover. If a layer does not read as
separate, the answer is a tonal step or a 1px rule — not a blur.

**The One-Ring Rule.** Overlays get exactly one edge treatment: `ring-1 ring-foreground/10`. Never a ring
plus a shadow, never a heavier ring for the "important" dialog.

## Shapes

Gently rounded, small, and consistent: everything derives from one `--radius: 0.625rem` (10px).

- **10px (`rounded-lg`)** — buttons, inputs, selects, segmented controls. The default for anything you can
  press or type into.
- **14px (`rounded-xl`)** — dialogs and popovers only. The largest radius in the system.
- **8px (`rounded-md`)** — skeletons, tooltips, list-item focus rings, small inner surfaces.
- **6px** — media inside the reading document (images, video, iframes) and native code blocks.
- **999px** — full pills: tag chips, feed fallback avatars, scrollbar thumbs, switch tracks, empty-state
  icon discs.
- **3px** — feed icons, the only place a (nearly) square corner is allowed, because a 16px favicon at 10px
  radius becomes a circle and stops reading as a favicon.
- **Borders** are always 1px and always `{colors.rule}`. There are no 2px borders, no dashed borders, and
  no dividers made of a background color.

### Named Rules

**The Smaller-Is-Tighter Rule.** Radius scales with the control, not with the screen: a 24px chip is
fully round, a 32px button is 10px, a 680px dialog is 14px. A large radius on a small control reads as a
pill and erases the "button" affordance.

## Components

Everything is a quiet row or a restrained control. The full stop is that a user should never be able to
point at a component and describe its *style* — only its job.

### Buttons

- **Shape:** 10px radius, no border in the default variant, 1px `{colors.rule}` in outline.
- **Primary:** Roasted Clay fill, On Clay text, 32px tall (`h-8`), 10px horizontal padding, 14px/500
  label, 1.5-unit gap to a 16px icon. One per view, and it only appears where the view has a single
  obvious next step (empty state's "Add feed", settings footer's "Done").
- **Sizes:** 24 (`xs`) / 28 (`sm`) / 32 (`default`) / 36 (`lg`) px; icon-only variants take square sizes
  (24/28/32/36). Top-bar icon buttons are 28px (`icon-sm`) with 16px glyphs.
- **Hover / Focus:** hover shifts the fill one tonal step (primary → 80% clay; ghost → Parchment; outline →
  Parchment). Focus is `focus-visible` only: a 2px solid 1px-offset ring in `--ring` (the button
  primitive adds a soft 3px `ring-3 ring-ring/50` halo around its own border). Pressed buttons translate
  down 1px — except sidebar rows and the settings rail, which opt out so the label does not jitter.
- **Destructive:** never a red fill. Ember at 10% background with Ember text; hover deepens to 20%.

### Rows (the signature component)

The system's real primitive is not a card — it is a row, in two variants that share one grammar.

- **Sidebar row:** Ghost button, `sidebar-row` class, `px-2 py-1.5`, 14px text, 16px feed icon, truncated
  title, and right-aligned 11px tabular unread count. Selected = `{colors.clay-soft}` wash, `aria-current`.
  Paused feeds drop to 60% opacity. Failed feeds get a red ring on the icon plus a 10px Ember reason line
  under the row. Hover reveals nothing — management actions live in the right-click context menu.
- **Group row:** Same ghost-button metrics as a sidebar row, with a folder icon (open when expanded, closed
  when folded), a truncated group name, and a right-aligned unread count. Clicking selects the group and
  toggles its feeds. `Uncategorized` uses the same row with an inbox icon, is not draggable, and has no
  rename/delete in its menu.
- **Article row:** Full-width button inside a `<li>` separated by `border-b border-border/70`, `px-4
  pt-2.5 pb-3`. Meta line (11px soft ink: feed · relative time, extended with the author when needed) →
  3-line-clamped 13px title → 1-line-clamped 12px summary. When the title fills all three lines the
  summary is dropped and the author joins the meta line, so long titles never push the row taller.
  Hover and focus wash to `--accent` at 70%; the open article holds the full wash. Unread is weight 500
  + ink; read is weight 400 + soft ink.
- **Shared rules:** no borders on the row itself, no cards, no hover lift, no trailing arrow. The selected
  state is the same wash in both variants so "where am I" looks identical in all three columns.

### Inputs / Fields

- **Style:** 32px tall, 10px radius, transparent background on paper, 1px `{colors.rule}` border, 10px
  horizontal padding, 13px text, Soft Ink placeholder.
- **Focus:** border turns clay plus the same soft 3px clay halo as buttons — the field never changes size.
- **Error:** `aria-invalid` turns the border and halo Ember; the message is a 12px Ember line under the
  field, never a toast. Add-feed uses a 2-row textarea for the URL rather than a single-line input, because
  pasting a long feed URL into a one-line field hides the part you want to verify.
- **Disabled:** 50% opacity and no pointer events; dark mode dims via `bg-input/80` rather than opacity
  alone so contrast holds.
- **Success:** a Parchment strip with a clay check and one sentence ("Added X" / "N articles fetched"),
  occupying the same reserved status row as the error strip. Success never closes the surface it
  happened in — the user closes it by choosing the next step (Open feed / Add another).
- **The status row is never blank.** That 52px well exists so an error does not resize the dialog, but an
  empty well reads as a form that failed to finish loading. At rest it holds the input's hint
  ("Enter adds, Shift+Enter inserts a newline; ⌘Enter parses the input as a feed address"); an error or a receipt replaces it in place.
- **Submit is disabled on empty input**, whitespace included. A clay Add button over an empty field is an
  invitation to a server round-trip that can only fail.

### Dialogs

- **Shape:** 14px radius, Fresh Sheet, 16px padding, no shadow, `ring-1 ring-foreground/10`, scrim of
  `black/10` plus `backdrop-blur-xs`.
- **Scale:** 384px for single-purpose prompts (add feed is 480px, settings is 680px). Settings is the only
  dialog with an internal two-column layout: a 152px Parchment nav rail on the left, a fixed
  `min(66vh, 520px)` scrolling content area, and a 44px-ish footer holding a footnote plus one 28px
  "Done" button. Fixing the height is deliberate: letting content size the dialog makes it jump between
  sections.
- **Narrow form (<640px):** one column. The rail becomes a five-cell horizontal strip directly under the
  header (16px icon above an 11px label, ~49px tall, active cell keeps the clay wash), the card grows to
  `100dvh − 24px`, the panel fills the width, and the footer stacks — note first, then a full-width 40px
  `Done`. A 152px rail inside a 390px viewport leaves ~180px of content, which wraps labels one word per
  line; that is a different form, not a smaller one.
- **Behavior:** state-machine dialogs (add feed) allow exactly one primary action per state and cannot be
  dismissed while working. Close is a 28px ghost icon button in the top-right corner.

### Navigation

- **Sidebar views:** three rows (Unread / All / Starred) as ghost buttons with 16px icons, right-aligned tabular
  counts, greyed when zero. Active row is the clay wash with `aria-current="page"`.
- **Tags:** 24px full-round chips, 11px text, 1px rule, Soft Ink; active chip gets a 40%-opacity clay
  border, clay wash and clay text. The rename affordance is a 12px pencil that fades in at 0 → 100% opacity
  on hover/focus within the chip group; tags are wrapped in a `div` with two sibling buttons because
  nested buttons are invalid.
- **Groups:** a 24px chevron button (rotates 90°, 150ms) plus a 500-weight row; the chevron is a separate
  button so keyboard users can actually fold.
- **Settings rail:** the same row grammar as the sidebar (ghost button, `aria-current`, `settings-nav-row`).
  Selection is the wash alone — no label tint, and no 150ms colour fade: pressing a rail item must not
  move or shimmer, only swap the background.
- **Drawer (below 768px):** the same sidebar promoted to a modal layer — `role="dialog" aria-modal`,
  Escape and a 28px ghost X close it, Tab cycles inside, and the closed state is `inert` so the off-canvas
  column leaves the tab order and the accessibility tree entirely. Separation is the scrim
  (`bg-foreground/20`) plus a 1px right rule; no shadow, which is why the No-Shadow Rule now has zero
  exceptions.

### Tooltip

Inverted solid `{colors.ink}` at 8px radius, 12px padding, 11px paper text, 4px offset, with a rotated
2.5px arrow. Tooltips are the only place text sits on ink, and they carry the information that used to
live in a status bar (last synced time on the refresh button).

### Splitter

A 2px-wide invisible hit area positioned to the *right* of the column line (so it never covers the 6px
overlay scrollbar), full column height, keyboard-operable (`role="separator"`, arrows ±8px, Shift ±32px,
Home/End to limits, double-click to reset). Its 1px indicator is transparent at rest and clay on
hover/drag — the only hover-revealed line in the shell.

### Feed Icon

16px, `3px` radius, `object-contain`, no referer. Three-level fallback: declared `iconUrl` → backend
favicon → a 16px full-round disc filled with a hue derived from the title and one uppercase initial at
9px/600 in white. A failed refresh draws `ring-1 ring-destructive ring-offset-1` around whichever form is
showing.

### Reader Code Block

A single tinted block (`rgba(0,0,0,.05)` light / `rgba(255,255,255,.08)` dark) with an 8px radius and a
1px inner-rule header strip carrying an 11px uppercase language label and a copy button. The strip is
transparent on the block's own fill so the top edge does not read as a lighter band. Tokens come from a
hand-written 4-color-plus palette (comment/string/number/keyword/title/attr), not a highlight.js theme
file: paper-family greys and Ember/Emerald/Amber at the same 55%-ish lightness as the shell accent.

### Loading Skeletons

Bars mirror the content they stand in for and keep its rhythm: 12px bars on a 12px gap, 24px between
paragraphs, one bar per text line, filled with Rule at 70%. They are **content-sized, never stretched**
to fill the panel — a `flex-1` line turns the reader into a stack of 30px slabs the moment the window is
maximised. The block is top-aligned like the article it replaces, and the list's shorter bars reuse the
same fill so both columns read as one material.

## Do's and Don'ts

Concrete guardrails taken from the incumbent implementation.

### Do:

- **Do** keep one accent fill per viewport, and let it be the clay wash or a single primary button.
- **Do** express selection as `{colors.clay-soft}`, with `aria-current` for the semantics.
- **Do** draw every border at 1px in `{colors.rule}`, and give each edge exactly one owner.
- **Do** set icons with a size class (`className="size-[16px]"`), 12–20px, line icons from Iconify in the
  application shell — MingCute by default, `tabler`/`lucide` when their glyph says the thing better;
  shadcn primitives keep lucide. 16px is the default for toolbar, sidebar-row, menu and
  dialog glyphs; 12–15px only inside dense status lines, 20px only in empty-state discs.
- **Do** remember that MingCute's "line" icons are filled outline shapes, not strokes: they cannot be
  thickened with `stroke-width`, so weight comes from size (13px → 16px) plus one hairline stroke
  (`[data-icon='mingcute'] path`, 0.6 unit on the 24px grid) applied by `iconCustomizer` in
  `vite.config.ts`, which tags every svg with its collection name. Stroke-based sets keep their own
  stroke and must not pick up that hairline. Do not add the fill variants just to look heavier.
- **Do** use `tabular-nums` on any number that updates, and `truncate` + `title` on any row label.
- **Do** give every column a 44px bar in every state, and `data-tauri-drag-region="deep"` on it.
- **Do** keep 11px for meta and 13px for content; reach for weight and ink/soft-ink before adding a size.
- **Do** ship both a light and a dark value for every new color token before it is used.

### Don't:

- **Don't** add a `box-shadow`, a gradient, a glass surface, or a 2px border.
- **Don't** move, scale, or re-weight a row when it becomes selected.
- **Don't** use Ember as a background fill for a destructive button; it is a 10% wash plus Ember text.
- **Don't** introduce a webfont, a display size above 26px, or any uppercase UI text outside settings
  section labels.
- **Don't** make the reading column wider than 44rem or let the list column flex with window width.
- **Don't** change font-weight on hover: it changes text width and makes the row jump.
- **Don't** put management affordances on hover in the sidebar; they belong in the context menu (and in
  Shift+F10 for keyboard).
- **Don't** treat older palette values quoted in code comments as current — `src/styles.css` is
  the normative source of truth for every color, radius, and duration in this document.
