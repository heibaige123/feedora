# Design System

> **`src/styles.css` is the normative source** for every color, radius and duration. This file explains
> the rules behind those values; if a number here disagrees with the stylesheet, the stylesheet wins.

## The world: "The Quiet Study"

A warm off-white desk, three columns of the same paper, one clay-brown pen, nothing else on the surface.
Feedora is a reading room, not a feed: the furniture is already in place, the light is dim but even, and
no element raises its voice. Everything is built from three materials — **paper, ink, a single clay
accent** — and every state change happens by tinting a surface, never by moving, lifting or glowing. The
one brighter sheet is never a column: it is what sits *above* the desk (a dialog, a menu), which is what
makes those layers read as in front without a shadow.

Density comes from typography and hairlines, not decoration. Structure is 1px rules at very low contrast;
the only filled surfaces are the selected row (a pale clay wash) and the one primary button on screen.
Chrome stays small and grey: 11px meta, 13px titles, 6px scrollbars, 44px bars. No gradients, no glass,
no icon larger than 20px in the shell.

The system is low-contrast on purpose, bounded by an accessibility floor: **body text ≥7:1** against its
surface, **secondary text ≥4.5:1**, so "quiet" never means "faint". The reading document inside the
sandboxed iframe is part of the same world — same paper, same ink — tuned for long-form Chinese web
reading at 1.8 line height, where the app chrome stops.

## Color

One warm neutral ramp (paper → ink), one clay accent, one ember red for destruction. Saturation stays
below what a marketing accent would use.

| Token | Light | Dark | Job |
| --- | --- | --- | --- |
| `--background` | `#f7f6f3` | `#171614` | The desk: app, sidebar, reading column, column headers |
| `--card` / `--popover` | `#ffffff` | `#201f1c` | The fresh sheet: dialogs, popovers, menus — above the desk |
| `--secondary` / `--muted` | `#f1eee8` | `#2a2824` | Quiet fill: secondary buttons, icon discs, ghost hover |
| `--foreground` | `#1c1b19` | `#ece8e1` | Ink: primary text, unread titles, tooltip fill |
| `--muted-foreground` | `#66615a` | `#a09a90` | Soft ink: meta, summaries, counts, read titles, placeholders |
| `--primary` / `--ring` | `#a55c2b` | `#d99a63` | Roasted clay: the only accent |
| `--primary-foreground` | `#fffaf5` | `#1b1712` | On clay — warm white, never `#000`/`#fff` |
| `--accent` | `#f4e8dc` | `#35281f` | Selection wash (rows, article rows, settings nav) |
| `--accent-foreground` | `#8a4a20` | `#e8b98f` | Readable clay on the wash |
| `--destructive` | `#b3261e` | `#f2b8b5` | Ember: errors, delete, failed-feed ring — a signal, never a theme |
| `--border` / `--input` | `#e4e0d8` | `#34312c` | Every 1px line |
| `--radius` | `0.625rem` | | Base radius; everything derives from it |

**Clay** appears as the primary button fill, a starred icon, the hovered splitter line, an active settings
nav label, unread dots. It is a pen, not a highlighter: at 55% lightness it reads ink-brown at small sizes.

**Tonal steps are small, so measure before assuming.** Parchment on paper is only 2.7 ΔL* — every parchment
disc carries a 1px rule to hold its edge, and the list's skeleton bars use `--border/70`. The clay wash on
paper is 4.3 ΔL*, so article-row hover sits at `/70`, not `/60` (2.5 ΔL* — invisible). Soft ink is tuned
against the *wash*, not white: `#66615a` holds 5.09:1 on solid `--accent`, 5.39:1 on the wash, 5.68:1 on
paper.

**The One Voice Rule.** Clay covers ≤10% of any screen: one primary button, or one selected row, or one
star. If two clay fills compete in a viewport, remove one — rarity is what makes a 32px button read as
"the" action.

**The Tinted-Selection Rule.** Selection changes the background to `--accent` and nothing else — no
border, no shadow, no weight change, no text color (the settings rail also turns its label clay, because it
marks a page, not a row). Weight changes reflow text and make the row jump.

**The Two-Theme Contract Rule.** Every semantic variable exists in both themes with the same role. Dark mode
lifts the accent and inverts paper/ink; it never just dims the light values. A color is not done until its
dark value exists.

## Typography

**UI and reading font:** the system stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
"Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif`). **Code:** `ui-monospace, SFMono-Regular,
Menlo, monospace`. No webfonts, no serif, no italics, no display sizes — hierarchy is 1–2px size steps,
400 vs 500, and the ink/soft-ink pair. Latin and CJK share one stack so localized labels sit on the same
baseline.

| Role | Spec | Where |
| --- | --- | --- |
| UI title | 500, 14px, 1.35 | Column headers, dialog titles, empty-state line. One per bar |
| Article title | 500 unread / 400 read, 13px, 1.4 | List rows — read vs unread is weight + ink→soft ink, nothing else |
| UI body | 400, 13px, 1.5 | Sidebar rows, settings, dialog copy; summaries step down to 12px |
| Action | 500, 14px, 1.2 | Button labels. Never uppercase, never letter-spaced |
| Meta | 400, 11px, 1.4 | Timestamps, authors, counts, sidebar section headers |
| Reading title | 700, 26px, 1.35, -0.01em | Article `<h1>`; clamped by the 44rem column, not its own max-width |
| Reading body | 400, 16px, 1.8 | The article. Paragraph gap `1.1em`; blockquote 3px rule + soft ink; media 100% wide, 6px radius; tables scroll sideways |
| Code | 400, 13px, 1.6 | Code blocks, plus the 11px language/copy strip. Wrapping is a preference |
| Inline code | 400, 0.9em (~14.4px) | One step down plus a 5% surface (dark: 8% white) and 4px radius — the surface says "code". Never borrow the block size |

**The No-Display Rule.** Nothing in the shell exceeds 14px, nothing in the reading column 26px. A screen
that "needs" a 24px heading needs fewer words.

**The Tabular Counts Rule.** Every number that can change in place is `tabular-nums`, so a 9→10 does not
twitch the row.

**The Unstacked-Stack Rule.** No webfonts: the first frame must render identically offline.

## Layout

Three columns via `react-resizable-panels` (`Group`/`Panel`/`Separator`). Numbers live in
`src/shared/lib/layout.ts`; preferences store pixels, the group converts to percentages at mount and back
on release.

- **Columns.** Sidebar 256px default, draggable 256–300 (it only grows). List 380px default, drag 300–600.
  At ≥1080px the reader takes `1fr`, never less than 360px; between 768–1079px there is no reader column,
  so the list owns the elastic span and the reader becomes a full-window overlay. The reader is the only
  part that absorbs width once all three exist.
- **Breakpoints.** `<768px` one column, sidebar as a drawer, list full width. `768–1079px` sidebar + list,
  reader is a fixed overlay with a back button. `≥1080px` all three, splitter visible. These are **JS
  decisions** (`useViewportWidth`), not media queries: `Group` only accepts `Panel`/`Separator`, so the
  drawer and overlay states must drop a column. Constants: `SIDEBAR_DRAWER_MAX_WIDTH`,
  `THREE_PANE_MIN_WIDTH`, plus `ReaderColumn`'s `min-[1080px]:`.
- **Splitters.** One `Separator` per seam in the three-column state only. It is the 1px line itself
  (negative margin keeps net flex width at zero), `role="separator"`, resets on double-click. The library's
  arrow keys move 5%, so `ColumnSeparator` intercepts them first: 8px / Shift 32px / Home / End. Drags
  commit on pointer-up **only for the seam being dragged** — growing the sidebar forces the list narrower,
  and that forced size must not overwrite the user's list width. The list ceiling is
  `window − sidebar − 360`, clamped at render time.
- **Top bars.** All three columns carry a 44px (`h-11`) header with a bottom hairline, **in every state** —
  they are the only drag surface on macOS. The list bar shows the feed's 20px avatar and name, then three
  28px ghost actions: refresh (feed view only), unread-only (`aria-pressed`), mark all read.
  A refresh in flight keeps full contrast (`focusableWhenDisabled`, so shadcn's `disabled:opacity-50`
  never lands), carries `aria-busy` and a progress cursor, and turns the glyph once every 2s: MingCute's
  refresh repeats every 180°, so the stock 1s spin reads as a 2 Hz flicker. Reduced motion fades it instead.
  A batch run adds a `3/10` count right of the title (11px, tabular, muted) and puts the same turning
  MingCute `loading-line` at 13px in each sidebar row the run is fetching — one animation, two places.
- **Traffic-light inset.** macOS gives the leftmost bar 88px of left padding (`.titlebar-inset`);
  other platforms 12px.
- **Reading column.** 44rem max-width, centered, `28px 32px 96px` padding (~43 CJK / ~89 Latin chars per
  line). It does not widen with the window; extra width becomes margin.
- **Reading progress.** A 2px clay bar under the toolbar on every width, no track behind it (only the
  filled part is drawn, so the empty rest never reads as a groove), `aria-hidden` +
  `pointer-events-none` so the header stays draggable; it never covers the first line. The rail, its
  percentage and the to-top glyph mount on the body's first paint, never on the iframe's `load` (that
  event waits for the article's slowest image). On desktop a 48px
  rail floats over the right margin, 24px in from the pane edge (clear of the body scrollbar): a 16px ring
  with the percentage, then one 24px row per body heading (never the article title). Each row is a 6px bar
  (48px for h1/h2, 36px deeper), so the rail reads as a barcode: passed sections soft ink at 70%,
  upcoming `--muted`, the active row 8px of clay, hover full ink. The active row is the last heading above
  a *reading line* 40% down the pane (64px floor, 360px ceiling) — a section becomes current as it enters
  the lower view while the user is still reading the top. Clicking pins the row until the user scrolls.
  The block centers vertically (`my-auto`, collapsing to zero when the rows need the height); only the row
  list scrolls. Rows are ≥24px (WCAG 2.5.8 target floor) and wheel events forward to the body at the list's
  scroll bounds. Hover/focus expands a panel to the left listing nearby headings (indented by level, H2/H3
  badge, active in clay), sized to content up to `100vw - 7rem`, rendering only what fits and marking
  clipped ends with `…` — never scrolling internally, never persistent, 160ms delayed close. Clicking
  scrolls the section 12px below the top. Under the rows sits a 15px to-top glyph in a 24px row, centered in
  the rail's column and always present, so appearing on scroll never shifts the rail: it scrolls the
  body to its first line, keeps its place while the rows scroll internally in a short pane, and stays
  muted until hovered. Desktop only (`max-md:hidden`): a full-width phone has no gutter.
- **Article summary block.** Inside the body document, between the meta line and the first paragraph: a
  10px-radius well one step off the paper (`#f2eee7` / `#221f1c`), held by an inset 1px hairline rather
  than a border so it never changes size, `13px 16px 14px` padding. The label is 10.5px/600 uppercase
  `letter-spacing: .09em` in clay (`#a55c2b` / `#d99a63`) behind a 12px four-point star — the only clay in
  the reading column, so the block reads as the app speaking, not the author. Text is 14.5px/1.75, one
  step under the body, and clamped to 8 lines with an ellipsis: a run-on sentence in the source can be a
  whole paragraph, and the article itself is right below. No headings, links or images, so the outline
  ignores it.
- **Summary-only articles.** No body document: the excerpt is a 34rem column (title, meta, summary, the
  "no full body" note, two open actions) centered both ways, `min-height: 100%` growing with the content so
  a long excerpt still starts at the top. No progress bar, no rail — nothing scrolls or jumps.
- **Spacing.** 4px base: sidebar rows `px-2 py-1.5`, article rows `px-4 pt-2.5 pb-3`, panel padding
  16–20px, 8px gaps inside a row, 0 between rows.
- **Density.** Two modes on `<html data-density>`: comfortable (`pt-2.5 pb-3`, ≈85px with a one-line
  title) and compact (6/8px, 8px shorter). Density compresses **rows only** — panels, sidebar and the
  reading column keep their geometry.
- **Scrolling.** The page never scrolls (`overflow: hidden`), each column owns its own. Primary areas use
  the overlay scrollbar (6px thumb, appears on pointer entry); menus use the native 6px bar with the same
  geometry. A thumb always sits **on its container's edge**: the horizontal inset belongs to the scroll
  content (`contentClassName`, e.g. the sidebar's `px-2`), never to a wrapper around the scroll host, or
  the bar drifts inwards and stops reading as one continuous edge with the list. The reading body has
  **no bar and no groove at rest**: the native scrollbar is a 6px
  transparent strip (still draggable, never painted), and the visible thumb is `.scroll-mark`, a plain
  element the host sizes from the document ratio and fades in while it moves — 700ms after the last
  move it goes back to `opacity: 0`. Styling `::-webkit-scrollbar-thumb` per class was not used because
  WebKit gives no guarantee of repainting it on a class change.
- **The one re-forming surface.** Below 768px settings stops being a dialog and becomes a full-screen
  sheet: no margin, no radius, no ring, `100dvh`, the 152px rail turns into a five-cell strip under the
  title (icon over an 11px label, ~49px cells) and the content column owns the scroll; at ≥768px it is a
  680px card with rail + fixed `min(66vh, 520px)` content.
- **Syntax colors are measured.** Every code token keeps ≥4.5:1 against the code surface (`#eae9e7`
  light). Atom One Light fails on warm paper (comment 2.12:1, string 2.64:1, title 3.34:1), so the light
  set is re-derived (`#63636a`, `#3a7339`, `#2f5cc0`, `#8a5f00`, `#046b94`, `#7d5500`) and the dark comment
  is lifted to `#9aa0ab`: same hue families, only lightness moves.
- **Focus is visible.** Every focusable element shows `:focus-visible`; a background wash alone (1.07:1) is
  not an indicator, so list rows add a 2px inset `ring-ring`.
- **Reserved slots.** A control that is only sometimes meaningful (mark-as-unread, preview/open on an
  article without a URL) keeps its box and hides with `visibility: hidden` — no sibling shifting, and it
  also leaves the tab order and the accessibility tree.

## Elevation and shape

Flat, always: **there is no `box-shadow` token**. Depth is surface brightness plus a 1px ring. A dialog is
`bg-popover` over `bg-black/10` + `backdrop-blur-xs`, edged by `ring-1 ring-foreground/10` (a hairline of
ink, not a cast shadow). The one exception is the hover hint (link tip, icon buttons): it is the only
layer allowed a cast shadow, because it floats over content it must stay legible on. Columns sit directly
on the page separated by
one hairline each, one owner per edge, so two columns never sum to 2px; in the two-column state the reader
is an overlay and draws no divider.

Tonal order: background → card/popover (layers above the desk only) → secondary (quiet fill, usually +1px
rule) → accent (hover/selected). Every step is a value shift of the same ramp, which is why nothing needs a
shadow.

**No-Shadow Rule.** No shadow at rest or on hover. If a layer does not read as separate, use a tonal step
or a 1px rule.

**One-Ring Rule.** Overlays get exactly one edge treatment: `ring-1 ring-foreground/10`. Never ring plus
shadow, never a heavier ring for "important".

Radii all derive from `--radius: 0.625rem`:

| Radius | Use |
| --- | --- |
| 6px (`sm` 0.6×) | media inside the reading document, native code blocks |
| 8px (`md` 0.8×) | skeletons, tooltips, list-item focus rings, small inner surfaces |
| 10px (`lg` 1×) | **default**: buttons, inputs, selects, segmented controls |
| 14px (`xl` 1.4×) | dialogs and popovers only — the largest in the system |
| 999px | pills: fallback avatars, scrollbar thumbs, switch tracks, empty-state discs |
| 3px | feed icons only: a 16px favicon at 10px becomes a circle and stops reading as a favicon |

Borders are always 1px `--border`: no 2px, no dashed, no dividers made of a background color.

**The Smaller-Is-Tighter Rule.** Radius scales with the control, not the screen: a 24px chip is fully
round, a 32px button 10px, a 680px dialog 14px.

## Components

Every component should be describable by its job, never by its style.

**Buttons.** 10px radius, no border in the default variant, 1px `--border` in outline. Primary: clay fill,
on-clay text, `h-8`, 10px horizontal padding, 14px/500 label, 1.5 gap to a 16px icon — one per view, only
where there is a single obvious next step (empty state's "Add feed"). Sizes 24/28/32/36,
icon-only square; top-bar icon buttons are 28px with 16px glyphs. Hover shifts one tonal step (primary
darkens 8%, ghost/outline go parchment); focus is `focus-visible` only with the primitive's 3px
`ring-ring/50` halo; pressed buttons translate down 1px except sidebar rows and the settings rail. Destructive
is never a red fill: ember at 10% with ember text, deepening to 20% on hover. A file picker is an outline
`Button` that clicks a hidden `<input type="file">`, never a hand-styled `<label>` — otherwise the row drifts
(taller, white on parchment, no focus ring).

**Rows are the real primitive**, in three variants sharing one grammar.

- *Sidebar row*: ghost button, `sidebar-row`, `px-2 py-1.5`, 14px text, 16px feed icon, truncated title,
  right-aligned 11px tabular count. Selected = wash + `aria-current`. Failed feeds get a red ring on the
  icon plus a 10px ember reason line. No hover affordances — management lives in the context menu.
- *Group row*: same metrics, folder icon (open/closed), truncated name, count. Click selects and toggles.
  `Uncategorized` uses the same row with an inbox icon, is not draggable, and has no rename/delete.
- *Article row*: full-width button in a `<li>` with `border-b border-border/70`, `px-4 pt-2.5 pb-3`. Meta
  line (11px soft ink: feed · relative time, plus author when needed) → 3-line-clamped 13px title →
  1-line 12px summary; when the title fills all three lines the summary is dropped and the author moves to
  the meta line. Hover/focus `/70` wash, the open article the full wash.
- *Shared*: no row borders, no cards, no hover lift, no trailing arrow. Selected looks identical in all
  three columns.

**Inputs.** 32px tall, 10px radius, transparent on paper, 1px border, 10px padding, 13px text, soft-ink
placeholder. Focus turns the border clay plus the same halo, without resizing. Error: `aria-invalid` makes
border and halo ember, with a 12px ember line under the field, never a toast. Disabled: 50% opacity, no
pointer events (dark mode dims via `bg-input/80` instead, so contrast holds). Add-feed uses a 2-row
textarea for the URL, because a one-line field hides the part you want to verify.

**Selects.** Same box as an input at the same height, 13px label, and the popup is exactly the trigger's
width, drops 4px below it and right-aligns to it — never centred, so it cannot poke out of a dialog. The
popup is one of the 14px overlays: `ring-1 ring-foreground/10`, no shadow, 4px inner padding, 32px rows
with an inset wash. Never Base UI's overlay-the-trigger mode (`alignItemWithTrigger`): it hides the current
value and eats the row underneath.

The **status row is never blank**: a 52px well that holds the input hint at rest ("Enter adds, Shift+Enter
inserts a newline; ⌘Enter parses the input as a feed address") and is replaced in place by an error or a
parchment success strip (clay check + one sentence). Success never closes the surface — the user closes it
by choosing the next step. Submit is disabled on empty or whitespace-only input.

**Dialogs.** 14px radius, fresh sheet, 16px padding, no shadow, one ring, scrim `black/10` + `backdrop-blur-xs`. 384px
for single prompts, add feed and edit feed 480px, settings 680px. Settings is the only two-column dialog: 152px
parchment nav rail, fixed `min(66vh, 520px)` content — 16px padding, 24px after the last row so a scrolled
list does not sit on the edge — and no footer, because the fixed height is what keeps it from jumping between
sections. Below 768px it becomes the full-screen sheet described under Layout.
**Settings rows are a label and its control.** No subtitle under the dialog title and no hint paragraph
under a row: an explanation belongs to the confirmation dialog of the action it guards (clear the
library, mark every article read), not under every switch. A row may still carry data on the right (a
size, a count).
Every control a row places on the right is one column: the select trigger, the number-and-unit field and
the action buttons all take `CONTROL_WIDTH` (`w-36`, 144px) and end on the same right edge, so switching
sections never shifts the form. A number with a unit keeps the unit inside the field's border. The native number spinner is hidden — arrow keys
step the value, and the platform's stepper crowded the unit into a second control.
State-machine dialogs allow exactly one primary action per state and cannot be dismissed while working. Close is a
28px ghost icon button, top-right.

**Navigation.** Three view rows (Unread / All / Starred) as ghost buttons with 16px icons, right-aligned
tabular counts greyed at zero, active = wash + `aria-current="page"`. Tags are the fourth row in the same
grammar, with the tag glyph and a chevron: it opens a 208px checklist popover of 32px rows (name, tabular
unread, 16px check when on), the 12px rename pencil fading in on hover/focus, and a "Clear tag filter" row
once a tag is on; the row itself carries the count of selected tags. Popover rows pair two sibling buttons
in a `div` because nested buttons are invalid. The
"Feeds" header is an 11px label plus the tabular count and no action button — a group is created from the
picker in the feed dialog. Groups pair a 24px chevron button (rotates 90°, 150ms) with the row so keyboard
users can fold. The settings rail reuses the row grammar and changes the wash alone — no label tint, no
color fade, no movement. Below 768px the sidebar becomes a modal layer: `role="dialog" aria-modal`, Escape
and a 28px X close it, Tab cycles
inside, and the closed state is `inert`; separation is the scrim `bg-foreground/20` plus a 1px rule, which
is why the No-Shadow Rule has zero exceptions.

**Tooltip.** One bubble, two owners: the reader's link tip and the top-bar icon hints (`Hint.tsx`) both
float `bg-popover` with a 1px `--border`, 8px radius, 12px/1.45 text, 4–8px padding, 6px offset, no
arrow. They are the **only** elements allowed a shadow (4/16 plus 1/4, 10%/8% ink): they hang over the
page instead of sitting in it, and the hairline ring alone left them unreadable over a body of text.
Labels come from `t()` and wrap rather than truncate; the refresh button's hint carries what a status
bar used to (last-synced time). The native `title` bubble is never used on an icon button.

**Toast.** The one result a dialog cannot carry: exporting and importing OPML report in a toast,
bottom-right, 320px, `bg-popover` with a 1px `--border` and the 8px small-overlay radius — no shadow,
because the No-Shadow Rule has no exception for something a dialog raised. 13px title, 11px soft-ink
second line (where the file went; what the import landed, plus when it gets fetched). It outlives the
dialog that raised it, and a failure arrives as Rust's `AppError.user_message`, English like every
error. Never a sentence under the buttons: that line pushed the agent section around and disappeared
the moment the dialog closed, before the reader knew whether it worked.

**Splitter.** A 2px invisible hit area to the *right* of the column line (clear of the 6px scrollbar), full
height, keyboard-operable. Its 1px indicator is transparent at rest and clay on hover/drag — the only
hover-revealed line in the shell.

**Feed icon.** 16px, 3px radius, `object-contain`, no referer. Fallback chain: `iconUrl` → backend favicon
→ a full-round disc filled with a hue derived from the title plus one uppercase initial (9px/600, white).
A failed refresh rings whichever form is showing with `ring-destructive ring-offset-1`.

**Reader code block.** One tinted block (`rgba(0,0,0,.05)` / `rgba(255,255,255,.08)`), 8px radius, 1px
inner-rule header strip with an 11px uppercase language label and a copy button (transparent on the block's
fill, so the top edge is not a lighter band). Tokens come from a hand-written six-role palette, not a
highlight.js theme.

**Mermaid diagram.** The same block, minus the `<pre>`: the label still reads MERMAID and the button still
copies the fence, while the drawn graph fills the body (`max-width: 100%`) with 12px of padding and is
themed from the body's own fg/muted/bg — never from the library's light default. It opens in the image
overlay at 100%, because a 1000px graph fitted into 44rem is not readable.

**Skeletons.** Bars mirror the content and keep its rhythm: 12px bars, 12px gap, 24px between paragraphs,
one bar per text line, `--border/70`. They are **content-sized, never stretched** — a `flex-1` line turns
the reader into slabs when the window is maximised. Same fill in list and reader so both read as one
material. The sidebar boots on the same bars (a 16px circular mark plus a title-width bar per row): the
shell is painted before the first query returns, and a launch must not wear the empty-state copy. Bars
cover that first paint only — a scope switch keeps whatever answer is already on screen, rows or the
empty copy, until the new list lands.

**Bars only cover wait, never text.** The excerpt-only article is the case that taught this: its own
summary is already in the database, so the reader paints that text at once and a 12px soft-ink line
(`Fetching the full text…`) stands where the missing-body copy will go. When the fetch fails the same line
switches to that copy, in place — no skeleton anywhere in the flow.

## Motion

Two speeds and one easing, in `src/styles.css`: `--motion-fast: 120ms` (something leaving),
`--motion-base: 180ms` (something arriving), `--ease-quiet: cubic-bezier(.2, 0, 0, 1)`.

Motion only ever says "this region's content was replaced". Nothing decorative: no entrance
animations for static chrome, no hover movement beyond the 1px press the buttons already carry,
no parallax, no bounce.

- The article list cross-fades when a scope switch replaces its rows — a View Transition keyed by
  `listGeneration` (`useLibrary`), `enter="quiet-fade-in"` / `exit="quiet-fade-out"`. Pagination,
  mark-read and background refreshes never animate; only a new scope does.
- The reading body never animates: it is an iframe, and a snapshot of it would be blank. The root
  stays live (`::view-transition-old(root){display:none}`) so the body and the chrome keep painting.
- Dialogs and popovers keep their Base UI fade/zoom; View Transitions are not stacked on top.
- Reduced motion: view transitions drop to 0s and the refresh glyph fades instead of turning.

## Do / Don't

**Do**

- Keep one accent fill per viewport; express selection as `--accent` with `aria-current`.
- Draw every border at 1px `--border`, one owner per edge.
- Size icons with a class (`className="size-[16px]"`), 12–20px: Iconify line icons in the shell, MingCute
  by default, `tabler`/`lucide` when their glyph says it better; shadcn primitives keep lucide. Remember
  MingCute's "line" glyphs are filled outlines — weight is size plus one hairline (`[data-icon='mingcute']`),
  never `stroke-width`.
- Use `tabular-nums` on anything that updates, and `truncate` + `title` on row labels.
- Give every column a 44px bar in every state, with `data-tauri-drag-region="deep"`.
- Reach for weight and the ink/soft-ink pair before adding a size, and ship a dark value for every new
  color before using it.

**Don't**

- Add a `box-shadow`, gradient, glass surface, 2px border, webfont, or display size above 26px.
- Move, scale, or re-weight a row when it becomes selected, or change weight on hover.
- Use ember as a destructive fill, or uppercase UI text outside settings section labels.
- Make the reading column wider than 44rem, or let the list column flex with window width.
- Put management affordances on hover in the sidebar; they belong in the context menu (and Shift+F10).
- Quote palette values from code comments as current — `src/styles.css` is the source of truth.

## The mark

`brand/` holds the identity; nothing else in the app draws it. The mark is **the feed sign in the same
materials**: two even ink arcs and one clay period, on a sheet of paper. The clay dot is not decoration — it is
the app's own unread dot, promoted to a brand element, which is why it is allowed to be the one accent here.

- **Grid.** 256 for the symbol, 1024 for the icon: dot radius 24, arc stroke 24, gap 16, so the mark's ink box is
  128 and the app tile is 820 with a 184 radius. Arcs are 90° ring sectors, not beziers.
- **Icon.** A cream (`--background`) tile with a 14 % hairline of `--foreground` holding its edge — the same
  trick the app uses on parchment discs. The tile is transparent outside its radius; iOS/Android masks come from
  `pnpm tauri icon brand/svg/app-icon.svg`, never hand-edited.
- **Reversed.** `#171614` tile, paper arcs, unchanged clay dot; the clay never changes hue between themes.
- **Small size.** Below 24 px (favicon, menubar) use `brand/svg/mark-small.svg`: the arcs thicken to 30 and the
  gaps tighten to 11, because the standard rhythm greys out.
- **Wordmark.** `feedora`, geometric monoline, drawn as outlines (no font licence, no re-typing). It pairs with
  the symbol at a fixed 42-unit gap and a 4-unit baseline drop; the lockup is never re-spaced by hand.

Usage rules, clear space, minimum sizes and the don'ts live in `brand/README.md`; the static icon set in
`src-tauri/icons/` and `public/` is derived from those masters.
