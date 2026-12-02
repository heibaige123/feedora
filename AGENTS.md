# AGENTS.md — Feedora development rules

Feedora is a **local-first, account-free, cloud-free** RSS reader: **Tauri 2** shell + **React 19** UI +
**Rust core**, one codebase for desktop (macOS/Windows/Linux) and mobile (iOS/Android), with external
agents driving subscriptions and groups through MCP/CLI. Current stage: Phase 1 wrap-up (see §12).

Where code lives is `docs/ARCHITECTURE.md`; visuals are `docs/DESIGN.md`; product facts are
`docs/PRODUCT.md`. Conflict order: **this file > DESIGN > PRODUCT > other docs > personal habit**.

## 1. One line

Collect what you want to read into a quiet local reader: no nudges, no recommendations, no uploads.

## 2. Environment

- macOS arm64, Node 24.19, pnpm 12.21. Frontend versions are **pinned exactly** in `package.json` (no
  `^`; the repo has one JS package and no pnpm catalog). Rust versions live in the root `Cargo.toml`
  `[workspace.dependencies]`; each crate inherits with `.workspace = true`.
- Rust exists **twice on purpose**: brew's `cargo`/`rustc` own `PATH`, while rustup (keg-only, at
  `/opt/homebrew/opt/rustup/bin`) provides the same-named toolchain with `llvm-tools-preview` — the only
  thing `cargo llvm-cov` and the iOS/Android cross targets accept. Keep both installed.
- `cargo-deny` and `cargo-llvm-cov` are installed (the latter in `~/.cargo/bin`, not on `PATH`); neither
  needs a daemon. Project MCP is `.pi/mcp.json` (Context7) and only loads once the project is trusted.
- Xcode + CocoaPods 1.17 + JDK 21 (`java_home -v 21` in `~/.zprofile`). **Android cannot build locally**
  (no cmdline-tools/platform-tools); iOS can.
- `pnpm-workspace.yaml` holds pnpm 12 policy only, each block with a why-comment: `allowBuilds`
  (postinstall: oxide/esbuild/hooks/oxlint parser) and `minimumReleaseAgeExclude` (the 24h publish gate;
  pnpm appends to it — never hand-write the list, let `…Prune` clean it).

## 3. Commands

```bash
pnpm install
pnpm dev              # tauri dev (Vite HMR + Rust hot restart)
pnpm build            # tauri build (current platform)
pnpm typecheck        # tsconfig.json (browser) + tsconfig.node.json (Node-side configs)
pnpm lint             # oxlint --type-aware + clippy -D warnings + rust file size + check-rules
pnpm lint:fix
pnpm lint:rules       # scripts/check-rules.ts alone
pnpm format           # oxfmt + cargo fmt
pnpm format:check
pnpm test             # cargo test --workspace + vitest
pnpm test:coverage    # cargo llvm-cov → target/llvm-cov (separate from target/)
pnpm lint:supply      # cargo deny (needs network for the advisory DB; not part of check)
pnpm test:e2e         # playwright on the Vite dev server with a fake Tauri core
pnpm check            # typecheck + lint + format:check + test
```

Run `pnpm check` before committing. **Never claim a check passed unless you ran it.**

## 4. Architecture red lines (non-negotiable)

1. **SQL exists only in `crates/db`** — never frontend, `src-tauri` commands, `crates/core`, or agents.
2. Dependency direction: `shared ← {db, feed, article} ← core ← {agent, src-tauri}`; reverse edges rejected.
3. **Business decisions never live in the repository layer**: dedupe, backoff, filtering, read policy and
   body fallback chains belong in `crates/core`.
4. The frontend never touches SQLite or fetches feeds: Tauri command → `crates/core`, always.
5. `crates/*` must not depend on `tauri`; only `src-tauri` may `use tauri::*`.
6. All external content (feed XML/JSON, article HTML, OPML, backups, agent input) is **untrusted**.
7. Inside a transaction only DB calls are allowed; no network/file/timers.
8. Tauri capabilities are a minimal allowlist: new plugins/commands update `capabilities/*.json`, and
   every permission is named explicitly. `core:default` is the only allowed core set (it is the minimal
   one the shell needs); wildcards (`*`) and plugin sets (`plugin:*`) are forbidden.
9. The renderer must not load remote code; CSP always on with `script-src 'self'`. Article bodies live in
   an `iframe sandbox` that **does** carry `allow-scripts`, because a sandbox without it puts the frame in
   "scripting disabled" state and silently drops every listener the parent attaches to that document
   (zoom, copy, link tips, key forwarding, progress — measured in WKWebView 2026-12-02, invisible in
   Chromium). Article code still never runs: the body document pins `script-src 'none'`, and `allow-scripts`
   outside `ReaderBody.tsx` is a violation.
10. **Agents must not touch SQLite**: MCP/CLI go through `crates/core` services; arbitrary SQL is forbidden.
11. IPC arguments are validated on the Rust side (`#[serde(deny_unknown_fields)]` + domain validators);
    frontend zod is UX-level pre-validation only.

## 5. Dependency admission

Every new dependency answers four questions first: does it run on desktop **and** mobile (unsafe or
platform-only code)? what is the size/compile cost? can <200 lines of ours replace it (concurrency limits,
backoff, URL normalisation, globs)? is it maintained?

Locked toolchain — **Rust + Tauri 2 + React 19 + Vite + Tailwind 4 + Base UI + MingCute/Tabler via
unplugin-icons + oxlint/oxfmt + rustfmt/clippy + vitest/cargo test**. No Electron, React Native, Expo,
ESLint, Prettier, turbo, NativeWind.

- **Icons, two layers** (ADR A29): business icons are Iconify through unplugin-icons, MingCute by default
  (`~icons/mingcute/star-line`, `-fill` for filled). When no MingCute glyph says the thing, take another
  stroke-based set (`~icons/tabler/browser`), never a filled set such as material-symbols. Every set needs
  its own exact-pinned `@iconify-json/<set>` because `autoInstall` is off. Sizes are
  `className="size-[15px]"` — `size={15}` is lucide's API and `[&_svg:not([class*='size-'])]:size-4`
  would stretch it anyway. `iconCustomizer` tags every svg with `data-icon="<collection>"`.
- **`src/shared/ui/**` keeps lucide-react** — that is shadcn's generated output and its icons are upstream.
- **UI primitives**: shadcn/ui source distribution over **Base UI**, `shadcn init -b base`. Primitives stay
  upstream-generated (only color/spacing/radius token mappings may change, never internal logic); product
  behaviour lives in `src/modules/<capability>/` and the shell in `src/app/`. No Radix/React-Aria builds,
  no MUI/Ant/Chakra. Package name is `@base-ui/react` (not `@base-ui-components/react`). Base UI uses
  `render`, not `asChild`, and `data-*` state (`data-popup-open`, `data-starting-style`, …).
- `src/shared/ui/**` is **excluded from lint and format** via `ignorePatterns` in `.oxlintrc.json` /
  `.oxfmtrc.json` (generated; formatting would pollute the next `shadcn add`). Those two lists are the only
  definition of what `pnpm lint`/`pnpm format` cover — both scripts pass no paths. It **must still
  typecheck and build**.

## 6. Data and security

- Time is UTC ISO-8601 in the DB; formatting happens only in the UI. IDs are application-generated
  (`Uuid::new_v4()` / sha256 hex), never SQLite autoincrement — internal log tables are the exception.
- XML/JSON parsing disables entities and DTDs; HTML passes the `ammonia` allowlist before storage; serde is
  strict; backups validate `formatVersion`/`schemaVersion`.
- External links: `http:`/`https:` only (`mailto:` inside article bodies only), always via the platform opener.
- No telemetry, crash reporting, or any default behaviour that sends user data out.
- Agent writes: read-only by default; writes need explicit opt-in; Plan → Apply (verify `baseRevision`) →
  undoable + audited.

## 7. Coding standards

**Rust.** `#![deny(unsafe_code)]`; `thiserror` + `AppError { code, user_message, source }`; no `unwrap()`
outside tests, no unexplained `expect()`; explicit types on public APIs; `clippy -D warnings` clean.
Limits are enforced: `clippy.toml` sets `too-many-lines-threshold = 60` and
`cognitive-complexity-threshold = 15`; `[workspace.lints]` denies `too_many_lines`, `unwrap_used`,
`expect_used`, `panic`, `todo`, `unimplemented` and the dead-code groups, and every crate opts in with
`[lints] workspace = true`. Clippy has no file-level lint, so `scripts/check-rust-file-size.ts` (400 lines)
runs inside `pnpm lint`. Tests are exempt through `clippy.toml`'s `allow-*-in-tests`; integration tests
(`crates/*/tests/*.rs`) are separate crates and start with
`#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]`. `too_many_lines` is not exempted by
that switch either — a long test helper carries a local `#[expect(…, reason = "...")]`.

**TypeScript.** Global state (zustand or any module-level singleton) lives only in
`src/shared/stores/<name>/`: `index.ts` is the public entry, `store.ts` the singleton + side effects, pure
helpers in `parse.ts`. `app/` and `modules/` never `create()` a store. `strict` +
`noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`; **`any` is forbidden** (use `unknown` + narrowing).
IPC types are generated by `specta`/`tauri-specta` into `src/shared/api/bindings.ts` — hand-written copies
are forbidden. Tailwind class order belongs to `oxfmt` (`sortTailwindcss` reads `src/styles.css`, covers
`cn`/`cva`): never hand-sort, run `pnpm format`. `oxlint-tailwindcss` rejects unknown/deprecated/conflicting
classes. Explicit return types on public APIs; soft limit 300 lines per file.

**Naming.** `snake_case` in Rust / `camelCase` in TS for domain objects; DB columns `snake_case`; Tauri
commands `domain_action` (`feeds_refresh`); MCP tools `snake_case` (`list_groups`).

**Copy.** All interface text goes through `t()` (non-component code: `translate(locale, …)`). The Chinese
dictionary `src/shared/i18n/zh/ui.ts` is the single source of keys; `en` mirrors it through
`Record<keyof typeof zhUi, string>`, so missing keys fail `tsc`. Language and preferences live in the
zustand store `src/shared/stores/preferences/` (ADR A25) — **no i18n Provider**, so `t()` works anywhere.
Pure helpers (`shared/lib/format.ts`, `modules/reader/lib/readerDocument.ts`) still take `locale` explicitly
and never read the store. **Error copy is not localized**: `AppError.user_message` is English and shown
as-is. New keys are prefixed by area (`sidebar.*` / `articles.*` / `settings.*`), with `_one` variants when
English needs a singular.

**Comments** explain why, never restate code, and are written in English. No `TODO` placeholders — if it
cannot be done, record it as a known gap in the relevant document.

**Where rules are enforced.** The mechanical subset of §4–§8 is checked by `scripts/check-rules.ts`, run by
`pnpm lint` (alone: `pnpm lint:rules`): layering and module entry points, SQL placement, Rust crate
edges/versions/lints, IPC argument structs, iframe sandbox, icon set/name/size, i18n location, CSP,
capabilities, exact versions, test placement, placeholders. Single-file syntax oxlint already expresses
(`no-eval`, `no-new-func`, `react/no-danger`) stays in `.oxlintrc.json`; the script is for repo-wide facts a
per-file pass cannot see. The script is authoritative for **mechanics**; this file stays authoritative for
**intent** and everything a script cannot judge. Change both in the same commit — and do not copy the rule
list here.

## 8. Tests

Where each suite lives: `docs/ARCHITECTURE.md` §4.

- Unit tests are `*.test.ts` (only `tests/src/**` is collected by `vite.config.ts`), e2e are `*.spec.ts`
  (`playwright.config.ts` `testDir`). DOM tests start with `// @vitest-environment happy-dom`.
- `src-tauri` validation tests live in `tests/src-tauri/` and exercise `pub` functions — no test backdoors.
- Rust `#[cfg(test)] mod tests` stays in the original module.
- Rust coverage: DB tests on real SQLite (`Connection::open_in_memory()`); migrations cover empty-DB run,
  stepwise upgrade, idempotency and tampered checksum. Feed fixtures: broken XML, Atom, JSON Feed, missing
  dates, oversized bodies. Sanitizer attack vectors and extraction fixtures. Agent: schema, permissions,
  Plan validation, `baseRevision` conflicts, undo replay.
- Frontend: pure functions and hooks in vitest, cross-component flows in playwright.
- **a11y** (`tests/e2e/shell/a11y.spec.ts`): axe WCAG 2 A/AA over the default three-pane, the settings
  dialog and dark mode. `iframe` is always excluded (site HTML); every case asserts `checkedNodes > 50`,
  because an empty page passes with zero violations.
- **E2E runs on the Vite dev server**, not in the Tauri shell: `tests/e2e/support/fake-backend.ts` injects
  `__TAURI_INTERNALS__` as an in-memory backend whose command names match `collect_commands![]`, so
  multi-step flows work. Network, SQLite and webview preview belong to `cargo test`. E2E is not part of
  `pnpm check`.
- No real-app (WebDriver) layer: `tauri-driver` is Linux/Windows only. Re-adding one means deciding the
  driver story again.
- Coverage: `crates/shared` ≥90%, other core crates ≥80% statements / 75% branches (`pnpm test:coverage`).
- Never delete tests or loosen assertions to make things pass; never leave `#[ignore]` on main.

## 9. Documentation

`docs/ARCHITECTURE.md` (layout, layers, import rules), `docs/DESIGN.md` (visual system),
`docs/PRODUCT.md` (product facts), `docs/THIRD_PARTY.md` (vendored agent skills). Update the matching file
in the same commit: folder/layer/import rule → ARCHITECTURE; visual → DESIGN; behaviour/interaction/copy →
PRODUCT. Markdown is never formatted (`.oxfmtrc.json` ignores `**/*.md`) because `oxfmt` realigns tables.

## 10. Workflow for every task

1. Read this file → the matching `docs/` file → `git status` → the existing implementation.
2. Project-local skills live in `.agents/skills/` (`.claude/skills/` symlinks it), pinned by
   `skills-lock.json`, updated with `npx skills update`: `rust-best-practices` before `crates/*`,
   `tauri-v2` before `src-tauri/`, `accessibility` before UI interactions, `shadcn` before
   `src/shared/ui/**` (use the pinned `shadcn` CLI, never `npx shadcn@latest`).
3. State the goal and acceptance criteria; do not guess.
4. Do one thing and close it as a verifiable loop; no opportunistic refactors of unrelated files.
5. Implement → `pnpm check` → manually verify the affected paths → update docs.
6. Report done / not done / known issues / next step.

## 11. Known traps

Compressed to one line each; the linked file or test carries the detail.

| Trap | Fact |
| --- | --- |
| Reading `counts` from a paginated article list | `articles_list` returns `counts: null` when `offset > 0` (`crates/core/src/lib.rs`): only the first page pays for the four whole-library scans |
| Expecting Tauri to give mobile background refresh | It does not: iOS decides, Android's floor is 15 minutes. Do foreground catch-up and show the last refresh time |
| `fetch()` in the WebView for feeds | CORS kills it. Fetching is always `reqwest` in Rust |
| `http://localhost:1420` in dev with CSP on | CSP must allow the dev server and the HMR socket; production narrows to `'self'` |
| System SQLite for `rusqlite` on Windows | Needs `bundled`, otherwise the version differs per platform |
| `#[tauri::command]` alone | It must also join `invoke_handler![]` in `src-tauri/src/lib.rs`. Missing it compiles and fails at runtime as `Command xxx not found` (hit 2026-12-01 with all 13) |
| Command name/argument casing | Rust `snake_case` → JS `camelCase` is automatic; hand-written bindings break. Use tauri-specta |
| Changing Rust output types without regenerating bindings | Debug builds rewrite `bindings.ts`; `cargo test -p feedora-app --test bindings` fails on drift. Manual: `UPDATE_BINDINGS=1 cargo test -p feedora-app --test bindings` |
| Upgrading `tauri` to 2.13 | Now unblocked, but `@tauri-apps/api` / `@tauri-apps/cli` must move with it — `tauri build` refuses on a minor mismatch |
| Assuming `pnpm typecheck` covers every TS file | `tsconfig.json` includes only `src` + `tests`; `vite.config.ts` / `playwright.config.ts` are `tsconfig.node.json` (`types: ["node"]`). New scripts must be added to `include`. The editor's inferred project ignores `include`, so `.d.ts` augmentations (`window.__TAURI_INTERNALS__`) need a `/// <reference>` at the use site |
| Skeleton bars stretched to fill the panel | A line keeps its own box (12px bar, 12px gap, 24px between paragraphs); `flex-1` made every line ~30px. Title bars stay `h-8`; `tests/e2e/reader/reader.spec.ts` asserts ≥12 bars ≤16px |
| `i64` across IPC | specta refuses (`number` cannot hold it) and export fails. Counts are `i32`; DB columns stay INTEGER |
| Assuming one `cargo build` is enough | First Tauri compile is 300+ crates, 3–8 minutes; CI caches `~/.cargo` and `target` |
| Adding a `.oxlintrc.json` `plugins` name | The field **replaces** the default set: re-list `typescript`/`unicorn`/`oxc`. `react` is on only for `react/no-danger`; `react-in-jsx-scope` (obsolete under React 19) and the six hook rules are explicitly off — removing those entries resurfaces ~500 findings |
| Mobile WebView fragmentation | Android WebView follows user updates, iOS follows the OS: baseline CSS only, test `100dvh` |
| External links inside `iframe sandbox` | No `allow-top-navigation`, and CSP `frame-src` excludes http(s) → the click dies. Fix with `on_navigation` on the main window → opener (`src-tauri/src/platform/window.rs`), never `postMessage` (§4.9) |
| Relative paths in blob documents | The base is `blob:…`. Inject `<base href="original URL">` (`src/modules/reader/lib/readerDocument.ts`) |
| Assuming `feeds.icon_url` has a value | 100% NULL locally. Fallback chain: `feeds_icon` → `/favicon.ico` → homepage `<link rel=icon>`; bytes cached under `icons/` and returned as `data:`. Parse the first 512KB (`fetch_prefix` — homepages can be MBs) and match `icon` as a substring, or `apple-touch-icon` is missed |
| Row buttons wobbling 1px when pressed | shadcn's `active:translate-y-px` + `transition-all`. Override in `styles.css` **outside `@layer`** (`.sidebar-row`, `.settings-nav-row`); `transition-none` / `active:translate-y-0` in `className` lose to variant order. Pinned by `tests/e2e/library/sidebar.spec.ts` and `tests/e2e/settings/settings.spec.ts` |
| setState or persisting on every drag frame | With `react-resizable-panels`, never setState in `Group`'s `onLayoutChange` — from frame 2 the hit regions break. Commit in `onLayoutChanged`, only for the seam in `engaged`. Anti-selection is `body { user-select: none }` |
| Adding copyable text to the shell | The shell is not selectable: add `select-text`/`select-all`. The body is a separate document and selectable without scripts — `allow-scripts` exists for parent listeners only and must never be added "so selection works" (§4.9). `tests/e2e/reader/selection.spec.ts` pins both |
| Assuming a Panel's width is exact px | Stored px vs library percent (3 decimals) vs Chrome 1/64px: a 1200 window measures 255.98. E2E rounds. After the window grows, `panel.resize(px)` must run after `requestAnimationFrame`, or the old `maxSize` clamps it |
| Assuming a dialog covers the web preview | The preview is a child webview (native view) above the DOM: every overlay calls `preview_set_visible(false)` (`covered` in `src/modules/reader/components/Reader.tsx`) |
| Computing child-webview coordinates from the DOM viewport | On macOS the origin is the window frame while the DOM viewport excludes the title bar (32pt): add `frame_height - innerHeight`. `titlebar_inset` handles it; hidden title bar → 0 |
| Dragging after hiding the macOS title bar | No system title bar to drag: bars need `data-tauri-drag-region="deep"` and capabilities need `core:window:allow-start-dragging` (**not in `core:default`**). Traffic lights `TRAFFIC_LIGHT` in `platform/window.rs`; reserved inset `.titlebar-inset` (88px) in `styles.css` — change both together |
| Assuming the window only drags when a top bar exists | Drag regions attach to DOM elements: every pane needs an `h-11` + `data-tauri-drag-region="deep"` bar in every state, including the empty reader |
| `set_position` + `set_size` in two calls | Both read back `bounds()` (logical) then set physical (fixed in wry 0.57.4): on scaled displays everything shrinks with dead space bottom-right. Use one `set_bounds` |
| Mixing pnpm and Rust directories | `cargo` knows nothing about pnpm: separate workspaces, `target/` gitignored |
| Whole backup/export `Vec<u8>` in memory | OOM on large DBs: stream to a temp file, replace atomically |
| Assuming unplugin-icons installs itself | `autoInstall` is off: `~icons/tabler/x` needs its exact-pinned `@iconify-json/tabler` (fails at `vite build`, not `tsc`), and the `jsx` compiler needs `@svgr/core` + `@svgr/plugin-jsx` (8.1.0) or every icon import throws `Cannot find package '@svgr/core'` |
| Sizing or thickening MingCute like lucide | `size={14}` is lucide's API — unplugin-icons emits `<svg>`, `tsc` rejects it, and shadcn Button stretches unsized icons to 16px: use `className="size-[16px]"`. `-line` glyphs are filled outlines, so `stroke-2` does nothing and `-fill` is too heavy: weight is size plus one 0.6-unit hairline on `[data-icon='mingcute']`, tagged by `iconCustomizer` in `vite.config.ts` |
| Drawing a border on both adjacent panes | 1px + 1px = 2px, visibly darker on paper. One owner per edge (sidebar `border-r`, list none, reader `border-l`), row dividers `--border/60`. `tests/e2e/shell/dividers.spec.ts` |
| Writing narrow-screen branches as `max-[767px]:` | Tailwind 4 compiles it to `(width < 767px)`, so at 767 nothing applies. Use `max-md:` / `md:`. The three-pane states are JS (`useViewportWidth` + `lib/layout`'s `SIDEBAR_DRAWER_MAX_WIDTH` / `THREE_PANE_MIN_WIDTH`) and must change together with `ReaderColumn`'s `min-[1080px]:` |
| Misspelled icon names still compiling | `~icons/*` declarations are wildcards: only `vite build` catches typos. Build before shipping icon changes |
| All shortcuts dead inside the body iframe | keydown does not cross documents. Forward only j/k/?/Esc from a listener the parent attaches to the body document (`src/modules/reader/lib/readerKeys.ts`); that listener only runs because the body sandbox has `allow-scripts` (§4.9). `tests/e2e/shell/keyboard.spec.ts` |
| Rebuilding the reader document on state that is not in it | Memoize on the fields that reach it (content/title/meta/url, theme and code options as primitives). `isRead`/`isStarred` patches or a recreated `options` object rebuild the blob and flash the body |
| Showing a body skeleton for every iframe load | The blob paints in a frame or two: `ReaderBody` waits 120ms and drops the skeleton two rAFs after `onLoad`. The iframe needs `bg-background` or it flashes white |
| Rendering a placeholder for a load that resolves locally | `articles_list` is SQLite, usually one frame: keep the previous rows, gate the skeleton behind `useSlowFlag(loading, 150)`, and give `ReaderEmpty` no loading copy |
| Binding the outline/progress once per `src` | `ready` is `readySrc === src`, so a remounted `ReaderBody` reloads the same blob into a new window without flipping it: listeners stay on the dead window (frozen ring, 100% at top). `ReaderBody` bumps `loadId` per `load`; `useReaderOutline` resets to 0 while `about:blank` |
| Reading article scroll from the host window | The host never scrolls (`body { overflow: hidden }`): read the body document through `lib/outline.ts`'s `scrollBoxOf`, which resolves the box that actually overflows |
| Driving the reading progress from `scroll` events inside the body iframe | A sandbox **without** `allow-scripts` disables scripting in that document: no scroll, click or keydown listener the parent attached fires (measured in a WKWebView harness: a sandboxed blob iframe scrolled to 1200 and `scrollingElement.scrollTop` reads 1200 from the parent, while window / document-capture / click listeners all logged 0; the same frame with `allow-scripts`, or without `sandbox`, fires normally). The rail therefore sat at 0% with the first section marked while the article was scrolled (hit 2026-12-02; Chromium e2e never catches it because events fire there). Fixes applied: the body sandbox carries `allow-scripts` with `script-src 'none'` (§4.9), and `useReaderOutline` still samples the position once per frame with `requestAnimationFrame` — four property reads, no renders when nothing moved — so a missing event can never freeze the rail again |
| Floating a rail over the article iframe | ① rows ≥24px (`target-size` under `wcag22aa`). ② wheel over the rail must be forwarded to `contentWindow.scrollBy`. Rail `pointer-events-none` with per-row `pointer-events-auto` (`ReaderOutline.tsx`, `tests/e2e/reader/outline.spec.ts`) |
| Capturing the pointer on `pointerdown` inside an overlay | Capture retargets the follow-up `click` to the overlay itself, so a button press reads as a backdrop click and closes the dialog — capture only once a drag passes its threshold (`ImageLightbox.tsx`). A `wheel` zoom needs a native listener too: React's root wheel handler is passive and `preventDefault` there is ignored |
| Measuring contrast with a regex | Tailwind 4 emits `oklab()`/`oklch()` and `/60` adds alpha: 4.72:1 measured as 3.42:1. Follow `tests/e2e/shell/contrast.spec.ts` or do not measure |
| Reusing white-background concentrations on paper | Same value, different look: `accent/60` is 4.5 ΔL* on white but 2.5 on paper. Hover `/70`, skeletons `border/70`, empty discs add a 1px `border-border`. Compute ΔL* first |
| Injecting e2e preferences in the persist shape | `feedora.preferences.v1` is a **flat** object, not `{ state: { … } }`; the wrong shape silently resets every field (that is why the dark contrast case ran light). Check `src/shared/stores/preferences/parse.ts` |
| "Mark all read" keyed only on feedId | `NULL` in SQL means the whole library: one click in a 2-article tag view wiped it. `MarkAllScope` takes three mutually exclusive scopes and treats an empty selection as the whole library. UI entry removed 2026-12-01; restore the fake-backend command with it |
| Primary button hover lightening to 3.38:1 | shadcn's `hover:bg-primary/80` lightens under white text. `styles.css` overrides outside `@layer` to darken 8% (5.52 light / 6.35 dark); re-measure if `--primary` changes |
| Leaving "new group/tag" drafts inside the popover | Pointer-down closes the popover and the dialog then reads stale state, so the tag vanishes. The dialog owns the drafts (`modules/taxonomy/hooks/useTaxonomyDraft.ts`) and resolves them at save (`resolveTags` / `resolveGroup`); the popover input intercepts Enter only |
| Inline code sharing the code-block font size | `.body code { font-size: 13px }` shrank inline code. Split: inline `.9em` + 4px surface; `.body pre code` restores `font-size: inherit` and clears the surface, or blocks shrink to 11.7px |
| Dropdowns in dialogs opening downward | Add-feed's group/tag pickers sit above the footer and one extra candidate covers "Add": the click hits a tag row and the submit never fires. Those two pass `side="top"` |
| Making a dialog full-screen on mobile | `DialogContent` ships `sm:max-w-sm` (384px): `max-md:max-w-none` loses between 640–767px because same-specificity variant order decides, so `SettingsDialog` also passes `sm:max-w-none`. Full-screen = `max-md:inset-0 max-md:h-dvh max-md:translate-0 max-md:rounded-none max-md:ring-0` |
| Using brew's LLVM for rustc coverage | Its `llvm-profdata` is a major version ahead of rustc and refuses the profile. `scripts/coverage.ts` uses the same-named rustup toolchain's `llvm-tools-preview` |
| Letting axe scan the body iframe | The body is site HTML that only passed ammonia: always `.exclude('iframe')`, and keep the `checkedNodes > 50` floor or an empty page passes |
| `os-theme-none` for OverlayScrollbars | Its CSS is `display: none !important` — the thumb vanishes. Use `os-theme-dark` and map `--os-*` to `--scrollbar-*` in an unlayered `.overlay-scroll .os-scrollbar` rule (layered loses to the library's `--os-size: 0`) |
| Content styles on the OverlayScrollbars host | The library inserts a viewport wrapper, so `flex gap-5` on the host spaces the scrollbars: the host carries size only (`relative`), `contentClassName` lands on the inner wrapper |
| Assuming SSRF is covered by pre-request validation | The real address appears at DNS time: `Acl` must attach to `dns_resolver` and to every redirect hop (keep `final_url`), and `.no_proxy()` must stay — a proxy resolving names itself disables the ACL |
| Assuming Clippy can enforce file length | It cannot (`too_many_lines` is function-level): `scripts/check-rust-file-size.ts` (400 lines) runs in `pnpm lint`. `[workspace.lints]` does nothing without `[lints] workspace = true`, and `crates/*/tests/*.rs` are separate crates needing the file-level `#![allow(...)]` |
| `cargo deny` inside `pnpm check` | It downloads the advisory DB: keep it as `pnpm lint:supply` in its own CI job |
| Editing an applied migration, even a comment | Checksums are verified at startup and startup fails. Migrations are immutable: new migration for schema changes; repair checksums only when the schema is known unchanged |

## 12. Current TODO

Phase 1 done: root config; `crates/shared` + `crates/db` (migrator, `001_init`, repositories); `src/` +
`src-tauri/` skeleton (three-pane shell, CSP, capabilities, shadcn `-b base`); the vertical slice
discover → add → fetch → parse → sanitize → dedupe → store → list / reader / read-starred → web body
fallback; tauri-specta `bindings.ts` with a drift test.

Remaining: (1) mobile `tauri ios` smoke test (`rustup target add aarch64-apple-ios`); (2) CI (`pnpm check`,
`pnpm lint:supply`, `pnpm test:coverage` thresholds, `pnpm test:e2e` with axe, both platform build smokes);
(3) Phase 2: concurrent fetching (3/2), `app://progress` events, scheduled refresh, OPML import/export.
