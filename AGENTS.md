# AGENTS.md — Feedora long-term development rules (Tauri single stack)

This file is always in force. Read it before starting a task, then read the matching document under `docs/`.
Conflict order: `AGENTS.md` > `docs/DESIGN.md` > `docs/PRODUCT.md` > other documents > personal habits.

---

## 1. One line

Feedora is a **local-first, account-free, cloud-free** cross-platform RSS reader: **Tauri 2** shell + **React 19 web UI** + **Rust core**, one codebase for desktop (macOS/Windows/Linux) and mobile (iOS/Android), with external agents able to drive subscriptions and groups through MCP/CLI.

Current stage: **Phase 0 design done, Phase 1 skeleton in progress**.

## 2. Environment

- Node `>= 24` (24.19.0 here), pnpm `12.21.0`, macOS arm64.
- Rust `1.100.0` (Homebrew cargo/rustc) + **rustup** (brew keg-only, installed at `/opt/homebrew/opt/rustup/bin`, **does not take over PATH**). The same-named toolchain `1.100.0-aarch64-apple-darwin` includes `llvm-tools-preview`: `cargo llvm-cov` can only use llvm-tools shipped by rustup (the brew rust sysroot has none), and iOS/Android cross-compile targets use it too.
- Supply-chain/coverage tools: `cargo-deny` (brew) and `cargo-llvm-cov` (`cargo install`, lands in `~/.cargo/bin`, not on PATH). Neither needs a daemon.
- Project-level MCP lives in `.pi/mcp.json` (currently Context7, no credentials; pi only reads it after the project is trusted). Prefer it when checking current library APIs instead of writing from training memory.
- Xcode 27.2 + CocoaPods 1.17.0 + JDK 21 (`/Library/Java/JavaVirtualMachines/temurin-21.jdk`, `JAVA_HOME` resolved by `java_home -v 21` in `~/.zprofile`).
- **Android cannot be built locally**: missing `cmdline-tools`/`platform-tools`/`platforms`/`build-tools` and `ANDROID_HOME`; iOS builds locally.
- Frontend dependency versions are **pinned in `package.json`** (exact versions, no `^`). The repo has one JS package, no pnpm catalog — an extra YAML layer only lets `pnpm add` bypass it.
- Rust dependency versions live in the root `Cargo.toml` `[workspace.dependencies]`; each crate inherits with `.workspace = true`.
- `pnpm-workspace.yaml` only holds pnpm 12 policy options, with a why-comment on each block:
  - `allowBuilds`: allows dependencies that need postinstall (oxide / esbuild / git hooks / oxlint parser). pnpm 12 does not run dependency build scripts by default.
  - `minimumReleaseAgeExclude`: pnpm 12 rejects packages published less than 24 hours ago (supply-chain protection). `oxfmt@0.81.0` was published that day, so it is exempted individually. pnpm appends newly trusted versions automatically, **do not hand-write the whole list**; drop entries once versions age, or let `minimumReleaseAgeExcludePrune` clean them.

## 3. Commands

```bash
pnpm install
pnpm dev              # tauri dev (Vite HMR + Rust hot restart)
pnpm build            # tauri build (current platform)
pnpm typecheck        # two projects: tsconfig.json (browser) + tsconfig.node.json (Node-side config files)
pnpm lint             # oxlint --type-aware + cargo clippy -D warnings + Rust file-size + hard architecture rules
pnpm lint:fix
pnpm lint:rules       # scripts/check-rules.ts alone (layers, SQL, icons, i18n, CSP, deps)
pnpm format           # oxfmt + cargo fmt
pnpm format:check
pnpm test             # cargo test --workspace + vitest
pnpm test:coverage    # cargo llvm-cov (separate toolchain + target/llvm-cov; first run compiles everything)
pnpm lint:supply      # cargo deny (licenses / banned TLS backends / dependency sources; needs network for the advisory DB, not in check)
pnpm test:e2e         # playwright (runs the UI in a browser with a fake Tauri core, seconds; includes a11y scans)
pnpm check            # typecheck + lint + format:check + test
```

Run `pnpm check` before committing. **Never claim a check passed unless you actually ran it.**

## 4. Architecture red lines (non-negotiable)

1. **SQL exists only in `crates/db`**. Frontend, `src-tauri` command layer, `crates/core`, and agents must never assemble SQL.
2. Dependency direction: `shared ← {db, feed, article} ← core ← {agent, src-tauri}`. Reverse dependencies (`db → core`) are rejected.
3. **Business decisions never live in the repository layer**: dedupe, backoff, filtering, read policy, and body fallback chains belong in `crates/core`.
4. The frontend never talks to SQLite or fetches feeds: everything goes Tauri command → `crates/core`.
5. `crates/*` must not depend on `tauri`. Only `src-tauri` may `use tauri::*`.
6. All external content (Feed XML/JSON, article HTML, OPML, backup manifests, agent input) is **untrusted input**.
7. Inside a transaction only DB calls are allowed; no network/file/timers.
8. Tauri capabilities are a minimal allowlist: new plugins/commands must update `capabilities/*.json` too; `"permissions": ["core:default", ...]`-style blanket grants are forbidden.
9. The renderer must not load remote code; CSP is always on with `script-src 'self'`. Article bodies are isolated in an `iframe sandbox` and must never get `allow-scripts`.
10. **Agents must not touch SQLite**: MCP/CLI only go through `crates/core` services; arbitrary SQL is forbidden.
11. IPC arguments must be validated explicitly on the Rust side (`#[serde(deny_unknown_fields)]` + domain validators); frontend zod is UX-level pre-validation only.

## 5. Dependency admission

Every new dependency must answer these before being added:

1. Does it run on both desktop and mobile (iOS/Android targets)? Does it introduce `unsafe`/platform-specific code?
2. Size and compile-time impact (Rust especially: features and dependency tree)?
3. Can it be replaced by <200 lines of our own (concurrency limits, backoff, URL normalization, globs)?
4. Maintenance status (recent releases, issue response).

Locked toolchain (do not replace): **Rust + Tauri 2 + React 19 + Vite + Tailwind 4 + Base UI + MingCute/Tabler via unplugin-icons + oxlint/oxfmt + rustfmt/clippy + vitest/cargo test**. No Electron, React Native, Expo, ESLint, Prettier, turbo, NativeWind.

Icons have two layers (ADR A29): **business icons come from Iconify through unplugin-icons, MingCute by default**, `import IconStar from '~icons/mingcute/star-line'` (`-line` outline / `-fill` filled). When no MingCute glyph says what the control does, take another stroke-based set instead of bending a metaphor: `import IconPreview from '~icons/tabler/browser'` (tabler and lucide sit on the same 24px grid and stroke weight; avoid mixing in filled sets such as material-symbols). Each set needs its own exact-pinned devDependency (`@iconify-json/<set>`) because `autoInstall` is off; `iconCustomizer` tags every svg with its collection as `data-icon`, which is what lets `styles.css` thicken only MingCute's filled-outline glyphs. Sizes are written as `className="size-[15px]"` — `size={15}` is lucide's API and only an invalid attribute on an SVG component, while shadcn Button's `[&_svg:not([class*='size-'])]:size-4` would still stretch it to 16px. **`src/shared/ui/**` keeps using lucide-react**: that is shadcn's generated output and the icons are part of upstream.

The UI primitive layer is fixed: **shadcn/ui source distribution + Base UI primitives**. Initialization is `shadcn init -b base` (`-b` accepts base / radix / aria; we only use base).

- shadcn primitives live in `src/shared/ui/` and **keep the upstream generated result**: only token mappings such as colors/spacing/radius may change; internal logic must not be rewritten. Product behaviour lives in `src/modules/<capability>/` (components, hooks, model, lib) and the shell in `src/app/`; see `docs/ARCHITECTURE.md`.
- `src/shared/ui/**` **is excluded from lint and format checks** (`oxlint` via `ignorePatterns` in `.oxlintrc.json`, `oxfmt` via `ignorePatterns` in `.oxfmtrc.json`): it is generated, and formatting would turn the next `shadcn add` diff into noise. It **must still participate in `tsc` and the build** — it is really imported, and skipping type checking abandons compile guarantees; if `pnpm typecheck` breaks after adding/upgrading a component, that must be fixed.
- Do not introduce the Radix build, the React Aria build, MUI, Ant Design, or Chakra.
- Package names: `@base-ui-components/react` is the old name (stuck at 1.0.0-rc.0); use only `@base-ui/react`.
- Base UI uses a `render` prop, not `asChild`, and state through `data-*` attributes (`data-popup-open` / `data-starting-style` / `data-ending-style`); style them with Tailwind 4's `data-[...]:` variants.

## 6. Data and security

- Time: always UTC ISO-8601 strings in the DB (`2026-11-30T12:00:00.000Z`); formatting happens only in the UI.
- IDs: application-generated (Rust `uuid::Uuid::new_v4().to_string()` / sha256 hex), never SQLite autoincrement; internal log tables are the exception.
- XML/JSON parsing disables entity expansion and DTDs; HTML goes through the `ammonia` allowlist before storage; JSON uses strict serde deserialization; backups must validate `formatVersion`/`schemaVersion`.
- External links only allow `http:`/`https:` (`mailto:` only inside article bodies) and always go through the platform opener.
- No telemetry, crash reporting, or any default behavior that sends user data out.
- Agent writes: read-only by default; writes require explicit opt-in; Plan → Apply (verify `baseRevision`) → undoable + audited.

## 7. Coding standards

**Rust**
- `#![deny(unsafe_code)]` (`crates/*`); errors use `thiserror` with `AppError { code, user_message, source }`; no `unwrap()` outside tests, no unexplained `expect()`.
- Explicit types on public APIs; `clippy -D warnings` must be clean.
- Limits are enforced, not advice. `clippy.toml` sets `too-many-lines-threshold = 60` (and
  `cognitive-complexity-threshold = 15`); the root `Cargo.toml` `[workspace.lints]` denies `too_many_lines`,
  `unwrap_used`, `expect_used`, `panic`, `todo`, `unimplemented` and the dead-code groups, and every crate opts in
  with `[lints] workspace = true`. Clippy has **no file-level lint**, so `scripts/check-rust-file-size.ts`
  (400 lines) runs inside `pnpm lint`. Tests are exempt through `allow-*-in-tests` in `clippy.toml`; integration
  tests (`crates/*/tests/*.rs`) start with `#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]`
  because that switch only covers `#[cfg(test)]` modules and `#[test]` functions. A genuinely long test helper
  carries a local `#[expect(clippy::too_many_lines, reason = "...")]` — `too_many_lines` is not exempted by the
  test switch either.

**TypeScript**
- Global state (zustand or any module-level singleton) lives only in `src/shared/stores/<name>/`, one folder per store: `index.ts` is the public entry (hook + types), `store.ts` holds the singleton and side effects (persistence / DOM writes), pure helpers such as `parse.ts` live separately (testable without DOM). `app/` and `modules/` must not `create()` new stores — that is exactly how "two copies of the same state" appears.
- `strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`; **`any` is forbidden** (use `unknown` + narrowing).
- IPC types are generated from Rust by `specta`/`tauri-specta` into `src/shared/api/bindings.ts`; **hand-written copies are forbidden**.
- Tailwind class order is owned by `oxfmt` (`sortTailwindcss` in `.oxfmtrc.json`, reading `src/styles.css`; `cn`/`cva` arguments included): never hand-sort classes, run `pnpm format` after adding utilities. `oxlint-tailwindcss` (`.oxlintrc.json` `jsPlugins`, same stylesheet via `settings.tailwindcss.entryPoint`) blocks unknown/deprecated/conflicting classes and hints at shorthand/canonical forms.
- Explicit return types on public APIs. Soft limit: 300 lines per file.

**General**
- Naming: domain objects `snake_case` (Rust) / `camelCase` (TS), DB columns `snake_case`, Tauri commands `domain_action` (`feeds_refresh`), MCP tools `snake_case` (`list_groups`).
- Comments explain "why", never restate code; do not leave `TODO` placeholders — if it cannot be done, record it as a known gap in the relevant document.

**Copy and i18n**
- All interface text goes through `useI18n()`'s `t()` (non-component code: `translate(locale, …)`); the Chinese dictionary `src/shared/i18n/zh/ui.ts` is the single source of keys, and `en` follows it via `Record<keyof typeof zhUi, string>`, so missing keys are caught by `tsc`.
- Preferences and language live in a zustand singleton store (`src/shared/stores/preferences/`, ADR A25), **no i18n Provider**: module-level state has no "inside/outside Provider" distinction, so `t()` works in any component. Pure helpers such as `shared/lib/format.ts` / `modules/reader/lib/readerDocument.ts` still take `locale` explicitly and must not read the store.
- **Error copy is not localized**: `AppError.user_message` is always English and shown as-is. Translating technical information only slows diagnosis.
- New keys are prefixed by area (`sidebar.*` / `articles.*` / `settings.*`); add `_one` variants when English needs a singular (`count === 1` takes precedence).

### Where rules are enforced

The deterministic subset of §4–§8 is machine-checked by `scripts/check-rules.ts`, run inside
`pnpm lint` (or alone as `pnpm lint:rules`): layering and module entry points, SQL placement, Rust
crate edges / versions / lints, IPC argument structs, renderer APIs and iframe sandbox, icon set /
name / size, i18n location, CSP, capabilities, exact dependency versions, test placement,
placeholders. The script is authoritative for **mechanics**; this file stays authoritative for
**intent** and for everything a script cannot judge (business-policy placement, untrusted input,
review, docs). Change both in the same commit, and do not copy the rule list here — the duplicated
copy is exactly what drifts.

## 8. Tests

Test directories (parallel to `src` and `src-tauri`, not scattered beside source):

```
src/                      # production code
src-tauri/                # production code
tests/
  src/                    # vitest, mirrors src/ (shared/lib/…, modules/reader/lib/…)
  src-tauri/              # shell integration tests (mounted via Cargo [[test]])
  e2e/                    # playwright + fake Tauri core, grouped by area:
    support/              #   harness, fixtures, in-memory fake-backend
    shell/ library/ reader/ feeds/ settings/   # one folder per capability
crates/*/tests/           # integration tests per crate (Cargo convention)
crates/*/src/**           # in-module #[cfg(test)]: Rust unit tests must stay beside the code to reach private items
```

- Unit test files are named `*.test.ts`, E2E files `*.spec.ts` (`vite.config.ts` only collects `tests/src/**`, so the two never compete), and `vite.config.ts` `test.include` only collects `tests/src/**`; files touching DOM put `// @vitest-environment happy-dom` on the first line.
- `src-tauri` command validation tests live in `tests/src-tauri/`; validated functions must be `pub` (exercise the crate's public API, do not add test-only backdoors).
- Rust `#[cfg(test)] mod tests` stays in the original module: that is the only way to test private functions.

- Rust: `crates/*` must have unit tests. DB tests use real SQLite (`Connection::open_in_memory()`); migration tests cover "empty DB full run / stepwise upgrade / idempotency / tampered checksum".
- Feed parsing must have real fixtures: broken XML, Atom, JSON Feed, missing dates, oversized bodies.
- Article: sanitizer vectors (XSS/`javascript:`/`data:`/`style` expressions), extraction fixtures.
- Agent: tool schema, permission checks, Plan validation, `baseRevision` conflicts, undo replay.
- Frontend: pure functions and hooks use vitest; cross-component flows use playwright.
- **Accessibility (`tests/e2e/shell/a11y.spec.ts`)**: axe scans WCAG 2 A/AA (`wcag2a/2aa/21a/21aa/22aa`) across "default three-pane + settings dialog + dark mode". `iframe` is always excluded — the body is site HTML that only passed ammonia, and the host must not answer for its alt text or heading order. Every case asserts `checkedNodes > 50`: when an exclude or route empties the page, axe passes with zero violations, and this floor is the real guard.
- **E2E runs on the Vite dev server, not inside the Tauri shell.** `tests/e2e/support/fake-backend.ts` injects a fake `__TAURI_INTERNALS__`; command names match `collect_commands![]` and it is an **in-memory backend** (write commands mutate state, read commands return it) rather than static values, so multi-step flows are testable. What it does not cover (network, SQLite, webview preview) belongs to `cargo test`.
- E2E is not part of `pnpm check`: it needs Chrome, takes seconds to tens of seconds, and lives in a separate CI job.
- There is no real-app (WebDriver) E2E layer: `tests/e2e/` on the Vite dev server plus `crates/*` tests are the whole suite. Re-adding one means deciding the driver story again on macOS (the official `tauri-driver` is Linux/Windows only).
- Coverage targets: `crates/shared` ≥ 90%, other core crates ≥ 80% statements / 75% branches; measure with `pnpm test:coverage` (llvm-cov instrumentation, output in `target/llvm-cov`, separate from the daily `target/` so two rustc fingerprints do not invalidate each other).
- Never delete tests or loosen assertions to make things pass; never leave `#[ignore]` on main.

## 9. Documentation

All hand-written documentation lives in `docs/`: `ARCHITECTURE.md` (folder layout, layer/import rules), `DESIGN.md` (visual system), `PRODUCT.md` (product facts), and `THIRD_PARTY.md` (vendored agent skills).

- Folder, layer, or import-rule change → `docs/ARCHITECTURE.md`.
- Visual/design change → `docs/DESIGN.md`.
- Product behavior, interaction, or copy change → `docs/PRODUCT.md`.
- Markdown does not go through `lint-staged`: `oxfmt` realigns tables, so hand-written docs rely on review, not formatting.

## 10. Workflow for every task

1. Read `AGENTS.md` → relevant `docs/` → `git status` → existing implementation.
   Project-local skills live in `.agents/skills/` (`.claude/skills/` is a symlink to it):
   - `rust-best-practices`: read before writing/changing `crates/*` (Apollo handbook, 9 reference chapters)
   - `tauri-v2`: read before touching `src-tauri/` (commands, capabilities, IPC, packaging)
   - `accessibility`: read before changing UI interactions (WCAG 2.2 + pattern list)
   - `shadcn`: read before adding/changing `src/shared/ui/**`, browsing the registry, or adjusting the design system (official `shadcn-ui/ui` skill; always use the pinned `shadcn` CLI, never `npx shadcn@latest`)
   Versions and sources are pinned in `skills-lock.json`; upgrade with `npx skills update`.
2. State the goal and acceptance criteria (do not guess).
3. Do one thing and close it as a verifiable loop; do not opportunistically refactor unrelated files.
4. Implement → `pnpm check` → manually verify the affected paths.
5. Update docs → report "done / not done / known issues / next step".

## 11. Known traps

| Trap | Fact |
| --- | --- |
| Assuming swapping to Tauri gives mobile background refresh | It does not. iOS decides, Android minimum is 15 minutes. Implement foreground catch-up refresh and show the last refresh time in the UI |
| Calling `fetch()` in the WebView to grab feeds | CORS kills it. Fetching always happens in Rust (`reqwest`) |
| Using `http://localhost:1420` in dev with CSP on | CSP must allow the dev server and HMR websocket; production narrows to `'self'` |
| Using system SQLite for `rusqlite` on Windows | Must enable the `bundled` feature so SQLite ships with the app; otherwise versions differ per platform |
| Adding a Tauri command with only `#[tauri::command]` | It must also be added to `invoke_handler![...]` in `src-tauri/src/lib.rs`. Missing it is not a compile error; the frontend only gets the string `Command xxx not found`, and `toAppError` shows it verbatim (hit on 2026-12-01: all 13 commands were missing) |
| Tauri command name/argument casing | Rust `snake_case` → JS `camelCase` conversion is automatic; hand-written bindings always break, use `tauri-specta` |
| Changing Rust output types without regenerating bindings | `src/shared/api/bindings.ts` is generated: debug builds (`pnpm dev`) rewrite it once, and `cargo test -p feedora-app --test bindings` compares it and fails on drift. Manual regeneration: `UPDATE_BINDINGS=1 cargo test -p feedora-app --test bindings` |
| Upgrading `tauri` back to 2.13 | Not blocking any more (the WebDriver E2E plugin that needed `gtk 0.18` is gone), but `@tauri-apps/api` / `@tauri-apps/cli` must move with it: `tauri build` refuses when the JS side and the Rust crate disagree on the minor |
| Assuming `pnpm typecheck` covers every TS file | `tsconfig.json` only includes `src` and `tests`; `vite.config.ts` / `playwright.config.ts` belong to `tsconfig.node.json` (`types: ["node"]`). The two projects are deliberately split: app code cannot see `process`/`node:fs`, Node-side can. New scripts or config files must update `include`, otherwise they are never checked (before 2026-12-01 `playwright.config.ts`'s `process.env.CI` was broken and unnoticed). Conversely, the editor's inferred project does not look at any tsconfig `include`, only the file's own `/// <reference>`, so `.d.ts` augmentations that enter via include (such as `tests/tauri-globals.d.ts`'s `window.__TAURI_INTERNALS__`) need a path reference at the use site, otherwise the CLI is green while the editor reports the missing property |
| Letting skeleton bars stretch to fill the panel | A skeleton line keeps the text's own box (12px bar + 12px gap, 24px between paragraphs). `flex-1` + `justify-between` inside the body skeleton made every "line" ~30px tall, so a maximised window turned the reader into a stack of slabs (user caught it 2026-12-02). Title bars stay at `h-8`; `tests/e2e/reader/reader.spec.ts` asserts at least 12 bars are ≤16px |
| Using `i64` across IPC | specta refuses to export `i64`/`u64` (TS `number` cannot hold them) and fails during export. Counts crossing IPC are always `i32`; DB columns stay INTEGER and are read as `i32` |
| Assuming one `cargo build` is enough | The first Tauri compile is 300+ crates, 3–8 minutes; CI must cache `~/.cargo` and `target` |
| Mobile WebView version fragmentation | Android system WebView versions follow user updates, iOS follows the OS; use only baseline CSS features and test things like `100dvh` |
| External link clicks inside `iframe sandbox` | Without `allow-top-navigation`, the click only tries to navigate the iframe itself, and CSP `frame-src` excludes http(s) → nothing happens. The fix is not `postMessage` (needs `allow-scripts`, violating §4.9) but `on_navigation` on the main window: wry's navigation proxy does not distinguish main frame from subframe, so it sees the iframe navigation; reject it and hand it to the opener (`src-tauri/src/platform/window.rs`) |
| Relative paths in blob documents | The document base is `blob:…`, so `/img/a.png` cannot resolve. Body documents must inject `<base href="original URL">` (`src/modules/reader/lib/readerDocument.ts`) |
| Assuming `feeds.icon_url` has a value | Most feeds are NULL (100% measured locally). Sidebar icons need a fallback chain: `feeds_icon` → `/favicon.ico` → homepage `<link rel=icon>`, bytes cached under `icons/` and returned as a `data:` URL. Two related gotchas: ① homepages can be MBs (Vox ~2MB), so `<link>` parsing uses `fetch_prefix` on the first 512KB; a hard cap would make such sites never get an icon; ② `apple-touch-icon` does not contain the standalone token `icon`, so checking `== "icon"` misses everything |
| Row buttons wobble 1px while pressed | shadcn Button's base includes `active:not-aria-[haspopup]:translate-y-px` + `transition-all`, shifting text. List/nav rows add classes in `styles.css` **outside any `@layer`** (`.sidebar-row` / `.settings-nav-row`) that disable `translate` (and `transition` when needed); adding `transition-none` / `active:translate-y-0` in `className` is unreliable: the former's variant chain differs, the latter depends on output order. `tests/e2e/library/sidebar.spec.ts` and `tests/e2e/settings/settings.spec.ts` each lock this with a coordinate check |
| Calling setState or persisting preferences on every drag frame | After switching separators to `react-resizable-panels`: **do not setState in `Group`'s `onLayoutChange`** — from the second frame on, the library's hit regions/pointer capture break, with "it stops after one drag". Commit only in `onLayoutChanged` after release, and only for the gap recorded in `engaged`: dragging the sidebar forces the list to yield, and must not overwrite the user's earlier list width (it must come back when the window grows again). Anti-selection still relies on `body { user-select: none }` (`styles.css`, **only article bodies are selectable**) |
| Adding text users want to copy into the shell | The shell is not selectable by default. Add `select-text` (or `select-all`) to the element, otherwise drag selection and ⌘A cannot reach it; form controls are already enabled in `styles.css`. **Do not** add `allow-scripts` to the body iframe for selection (§4.9): the body is a separate document and is selectable by nature. `tests/e2e/reader/selection.spec.ts` pins both sides |
| Assuming a Panel's width is exact px | Preferences store px, but the library works in percentages (`defaultLayout` rounds to 3 decimals) and Chrome layout units are 1/64px, so a 1200 window measures 255.98 instead of 256. E2E always `Math.round`. Also, after the window grows, the list must return to the user's width: in the effect, call `panel.resize(px)` **after `requestAnimationFrame`** — calling in the render frame is clamped by the old `maxSize` (the library has not rebuilt constraints for the new axis width). `listWidthCeiling = window − sidebar − 360` still clamps at render time only; the in-memory value does not change |
| Assuming a dialog covers the web preview | The preview is a child webview (native view), always above DOM; `z-index` does nothing. Every overlay must call `preview_set_visible(false)` to yield (`covered` in `src/modules/reader/components/Reader.tsx`) |
| Computing child webview coordinates from the DOM viewport | On macOS the child webview origin is the **window frame** top-left, while the DOM viewport is inset by WebKit for the title bar (32pt measured). Add `frame_height - innerHeight`, otherwise the preview shifts up, covers the reader toolbar, and leaves a gap at the bottom. **With the title bar hidden the two are equal, so the inset is naturally 0** (`titlebar_inset` already computes this; no change needed) |
| Assuming the window is still draggable after hiding the macOS title bar | With `titleBarStyle: Overlay` + `hiddenTitle` there is no system title bar to drag: the three top bars need `data-tauri-drag-region="deep"`, and capabilities must include `core:window:allow-start-dragging` (**not in `core:default`**). Missing it does not error, the window just will not move; traffic-light placement lives in `TRAFFIC_LIGHT` in `platform/window.rs` (18, 24: wry's y is "container height − button height", 18 equals AppKit's default at the top, each +1 moves 1pt down), and the reserved inset is `.titlebar-inset` in `styles.css` (88px, gated on `data-platform`, written by `src/app/main.tsx` before the first frame) — change one and you must change the other |
| Assuming the window only drags when the top bar exists | Drag regions attach to DOM elements, not the window: when no article is selected the reader empty state had no top bar, so that area would not drag. Every pane must have an `h-11` + `data-tauri-drag-region="deep"` bar in every state (the empty div in `Reader`'s empty branch exists for this) |
| Calling `set_position` + `set_size` separately | Both Tauri commands read back `bounds()` internally before `set_bounds`, and wry's getter returns **logical** pixels while the setter interprets **physical** pixels (fixed in wry 0.57.4). On scaled displays the dpr is divided twice: everything one notch smaller with empty space bottom-right. Always use a single `set_bounds` |
| Mixing pnpm and Rust directories | `cargo` does not understand pnpm workspaces; Rust has its own `Cargo.toml` workspace; `target/` must be gitignored |
| Putting whole backup/export `Vec<u8>` in memory | Large databases OOM; stream to a temp file and atomically replace |
| Assuming `unplugin-icons`' `jsx` compiler is dependency-free | Its JSX output goes through svgr, so `@svgr/core` + `@svgr/plugin-jsx` (both 8.1.0) must be installed, otherwise every icon import fails with `Cannot find package '@svgr/core'`; also disable `autoInstall`, whose default downloads missing icon sets at build time |
| Writing `size={14}` for MingCute icons | That is lucide's API. unplugin-icons emits plain `<svg>`, `size` is not in `SVGProps`, and `tsc` rejects it; more subtly, shadcn Button's `[&_svg:not([class*='size-'])]:size-4` forces unsized icons to 16px. Always `className="size-[16px]"` |
| Trying to bolden a MingCute icon with `stroke-width` utility classes | MingCute 1.2.10's `-line` variants are **filled paths outlining** the stroke (`fill="currentColor"`, no `stroke` attribute), so `stroke-2`/`stroke-width` does nothing and swapping to `-fill` is far too heavy. The shell gets weight from size (13px → 16px) plus one 0.6-unit stroke on the outline in `styles.css`, which needs the `data-icon="mingcute"` tag that unplugin-icons' `iconCustomizer` in `vite.config.ts` writes from the **collection name** onto every icon svg — hardcode it and stroke-based sets (tabler/lucide) get the extra stroke too and render 1 step too bold |
| Adding an icon set without its JSON package | `autoInstall` is off, so `~icons/tabler/browser` is just an unresolved virtual module until `@iconify-json/tabler` is an exact-pinned devDependency; the failure appears at `vite build`, not at `tsc` (the `~icons/*` declarations are wildcards) |
| Drawing a border on both adjacent panes | The result is 2px, visibly darker on light backgrounds. Only one pane may draw each edge (this project: sidebar `border-r`, list none, reader `border-l`), and row dividers use `--border/60` at 1px. `tests/e2e/shell/dividers.spec.ts` guards it |
| Writing narrow-screen branches as `max-[767px]:` | Tailwind 4 compiles it to `(width < 767px)`, so exactly at 767 **neither side applies** — the sidebar is neither drawer nor fixed column and spreads across the screen (hit on 2026-12-01). Use the built-in `max-md:` (`< 768`) for narrow and `md:` / `min-[768px]:` for wide. The three-pane skeleton now renders conditionally from JS (`useViewportWidth` + `lib/layout`'s `SIDEBAR_DRAWER_MAX_WIDTH` / `THREE_PANE_MIN_WIDTH`): `Group`'s direct children can only be `Panel`/`Separator`, so drawer and overlay states must drop a column. `ReaderColumn` still has `min-[1080px]:`; both places must change together |
| Misspelled icon names still compiling | `~icons/*` module declarations are wildcards, so typos like `~icons/mingcute/star-lien` are invisible to `tsc` and only fail at build. Run `pnpm exec vite build` before shipping icon changes |
| All shortcuts dead when focus is inside the body iframe | keydown does not bubble across documents: `useShortcuts` listens on the host window and never sees iframe keys. The fix is a forwarding layer on the iframe document (`src/modules/reader/lib/readerKeys.ts`, only j/k/?/Esc, never intercepting modifier keys), not adding `allow-scripts` to the body (violates §4.9). Cases: the two iframe cases in `tests/e2e/shell/keyboard.spec.ts` |
| Rebuilding the reader document on state that is not in it | `Reader` memoizes the iframe HTML on the fields that actually reach it (content/title/meta/url, theme and code options reduced to primitives). Putting the whole `detail` in the deps means every `isRead`/`isStarred` patch — mark-as-read fires right after open — rebuilds the blob, swaps the iframe `src`, and flashes the body; including the `options` object (recreated on unrelated preference changes) does the same. Cases: "read and star updates do not reload the article body" in `tests/e2e/reader/reader.spec.ts` |
| Showing a body skeleton for every iframe load | The blob document is local and paints in a frame or two, so mounting the skeleton immediately makes every article switch flash placeholder lines. `ReaderBody` waits 120ms before revealing it, and drops it two `requestAnimationFrame`s after `onLoad` (load fires before the first paint). The iframe also carries `bg-background`, otherwise its unpainted box flashes white against the paper shell |
| Rendering a placeholder for a loading state that resolves locally | `articles_list` is a SQLite page, not a network call: it usually lands inside one frame. Swapping the list for `ListSkeleton` on `loading` and giving the reader empty state a `loading` title (`Opening…` → `No article selected`) paints two different screens on every subscription switch — the flicker users report. `ArticleList` keeps the previous rows and gates the skeleton behind `useSlowFlag(loading, 150)`; `ReaderEmpty` has no loading branch at all. Cases: "a fast scope switch keeps the rows and never paints the skeleton" and "switching scope never flashes a loading copy in the reader" |
| Reading the article scroll position from the host window | The host never scrolls (`body { overflow: hidden }`), so progress must come from the body document: listen on `frame.contentWindow` and read `contentDocument.scrollingElement`. The blob is same-origin, so the host may attach listeners and measure headings without giving the iframe `allow-scripts`. `src/modules/reader/hooks/useReaderOutline.ts` binds on iframe load, re-measures through a `ResizeObserver` (images grow the body), and reads heading offsets once per layout instead of calling `getBoundingClientRect` on every scroll frame |
| Floating a rail over the article iframe | Two hard requirements. ① Rows must be ≥24px: axe runs `target-size` under `wcag22aa`, and a 16px row fails the article a11y case. ② Wheel over the rail does not reach the iframe, so a pointer parked at the right edge would stop scrolling the article — forward `deltaY` to `contentWindow.scrollBy` (the rail's own list scrolls first while it overflows). Keep the rail `pointer-events-none` with per-row `pointer-events-auto`, otherwise the ring and gaps swallow clicks/selection in the body (`ReaderOutline.tsx`; case: `tests/e2e/reader/outline.spec.ts`) |
| Measuring contrast with a regex | Tailwind 4 emits `oklab(...)` / `oklch(...)`, so `match(/\d+/g)` grabs oklab triples; `bg-accent/60` also has alpha, and treating it as opaque loses a chunk. Measured 4.72:1 as 3.42:1. Either follow `tests/e2e/shell/contrast.spec.ts` (canvas normalization + alpha compositing up the ancestor chain) or do not measure |
| Reusing concentrations defined on white on the paper background | All three panes now share one paper color (the list's `bg-card` became `bg-background` on 2026-12-01). The same value does not look the same on white and paper: `accent/60` is 4.5 ΔL* on white but 2.5 ΔL* on paper, `bg-muted` 5.8 vs 2.7, so row hover moved to `/70`, skeletons use `border/70`, and empty-state discs add a 1px `border-border`. Compute ΔL* before touching these light variables; do not eyeball on white |
| Writing injected e2e preferences in the zustand persist shape | `feedora.preferences.v1` stores a **flat** object (`parsePreferences` reads `theme` directly), not `{ state: { ... } }`. The latter resets every field to defaults and leaves `html` light, so `tests/e2e/shell/contrast.spec.ts`'s "dark mode still passes AA" ran in light mode for a long time (found 2026-12-01). Check how `src/shared/stores/preferences/parse.ts` reads values before injecting unknown shapes |
| "Mark all read" keyed only on feedId | It used to be `selection.kind === 'feed' ? feedId : null`, and `NULL` in SQL means **the whole library** — one click in a 2-article tag view cleared the entire library and could not be undone (caught by critique on 2026-12-01). The command takes three mutually exclusive scopes `feedId / categoryId / tagId`; repository `MarkAllScope` treats all three as "whole library" only when all are empty. **The UI entry was removed on 2026-12-01 (user request)**, leaving only `crates/core` → `src-tauri` commands and `bindings.ts`'s `articlesMarkAllRead`; when reintroducing it, restore the scoped `articles_mark_all_read` implementation in the fake backend and the e2e scope cases |
| Primary button hover lightening to 3.38:1 | shadcn's default variant is `hover:bg-primary/80`: 80% clay over paper white lightens the background and white text drops to 3.38. `src/shared/ui/` cannot change, so `styles.css` overrides it **outside `@layer`** to "darken 8%" (5.52 light / 6.35 dark). Re-measure after changing `--primary` or the button library |
| Leaving "new group/tag" drafts inside the popover | After a pointer event closes the popover, the dialog's "Save" reads stale popover state before re-render — type a tag, save directly, and the tag silently disappears. Drafts must be owned by the dialog (`modules/taxonomy/hooks/useTaxonomyDraft.ts`), with `resolveTags` / `resolveGroup` resolving at save time; this also fixes the Add feed Enter conflict: the popover input only intercepts Enter, otherwise Enter becomes submitting the feed |
| Inline code and code blocks sharing one `font-size` | `.body code { font-size: 13px }` was meant for code blocks but also hit inline `<code>`: 13px monospace inside 16px prose with no background reads as "this word suddenly shrank" instead of "this is code" (user caught it with a Go blog's `encoding/json/v2` screenshot on 2026-12-02). Now split in two: inline `.9em` (14.4px) + `padding .1em .32em` + 4px radius + light surface, and `.body pre code` restores `font-size: inherit` and clears the surface/padding — miss that rule and code blocks shrink to 11.7px. Case: `tests/e2e/reader/reader.spec.ts`'s "inline code is one step smaller" |
| Dropdowns in dialogs opening downward by default | Add feed's group/tag inputs sit right above the footer, and one more candidate covers the "Add" button: the click hits a tag row, silently changes the selection, and the submit cannot fire. Those two pass `side="top"`; the edit-feed dialog opens downward because it is far enough from the footer |
| Using brew's LLVM for rustc coverage | `/opt/homebrew/opt/llvm`'s `llvm-profdata` is one major version newer than rustc's and refuses the profile after compilation finishes. `scripts/coverage.ts` finds the same-named rustup toolchain from `rustc -vV` and uses its `llvm-tools-preview`; when missing it prints `rustup toolchain install … --component llvm-tools-preview` |
| Letting axe scan the body iframe | The body is site HTML that only passed ammonia; axe counts missing alt text and skipped heading levels as our violations. `a11y.spec.ts` always `.exclude('iframe')`. The other trap is passing on an empty page: always assert the `checkedNodes` floor |
| Disabling OverlayScrollbars' theme with `os-theme-none` | Its CSS is exactly `.os-theme-none.os-scrollbar { display: none !important }` — the thumb disappears and it looks like "no scrollbar is drawn". Use `os-theme-dark` as a shell and map `--os-*` to this project's `--scrollbar-*` in an unlayered `.overlay-scroll .os-scrollbar` rule. **Must be outside `@layer`**: the library's styles are unlayered, and layered declarations of the same property lose to its initial values (`--os-size: 0`) |
| Putting content styles on the OverlayScrollbars host | The library inserts a `[data-overlayscrollbars-viewport]` wrapper inside the host. `flex flex-col gap-5` on the host applies to the viewport and scrollbars, losing the content's own spacing (the edit-feed dialog became 40px shorter and a dropdown covered "Save"). The host carries size only; `contentClassName` must land on the inner wrapper, and the host needs `relative`, otherwise absolutely positioned scrollbars pile up at (0,0) with zero size |
| Assuming SSRF is covered by pre-request validation alone | For user-supplied domains, `validate_url` only checks literals and host rules; the real address appears at DNS time. `Acl` must also attach to `dns_resolver` (filtering at connection time, closing DNS rebinding) and to every redirect hop; do not hand redirects to the library's `redirect_policy` and lose `final_url`, and do not remove `.no_proxy()` (a proxy resolving domains itself silently disables the ACL) |
| Assuming Clippy can enforce file length | It cannot: only `too_many_lines` (function level, threshold in `clippy.toml`) exists, so the 400-line file cap is `scripts/check-rust-file-size.ts`, run by `pnpm lint`. Also `[workspace.lints]` does nothing for a crate that has no `[lints] workspace = true`, and `allow-unwrap-in-tests` does not reach `crates/*/tests/*.rs` (separate crates, not `#[cfg(test)]` modules) — those need the file-level `#![allow(...)]` |
| Putting `cargo deny` in `pnpm check` | It downloads advisory-db by default (network), slowing down or failing offline/CI first runs. Keep it as the separate `pnpm lint:supply` command and run it in a CI job (which already has network for installing dependencies) |
| Editing an applied migration file, even a comment | The checksum stops matching `schema_migrations` and startup fails with "A migration file changed after it was applied". Migrations are immutable: change the schema with a new migration. For a local dev DB, reset it, or repair the recorded checksums after confirming the schema is unchanged |

## 12. Current TODO (Phase 1 wrap-up)

Done (2026-12-01):

1. ~~Root config~~ (pnpm policies, oxlint/oxfmt, rustfmt/clippy, git hooks).
2. ~~`crates/shared` + `crates/db`~~ (migrator + `001_init` + repository layer + tests).
3. ~~`src/` + `src-tauri/` skeleton~~: three-pane layout, CSP, capabilities, `app_info`/`db_stats`, shadcn (`-b base`) primitives (source in `src/shared/ui/`, generated on demand).
4. ~~`crates/feed` + `crates/article` + `crates/core` vertical slice~~: discover → add → fetch → parse → sanitize → dedupe → store → list / reader / read-starred → web body fallback.

Remaining:

1. ~~`tauri-specta` generates `src/shared/api/bindings.ts`~~ (done 2026-12-01: command list converged in `builder()`, typed events, generated-diff test).
2. Mobile `tauri ios` smoke test (rustup installed; still needs `rustup target add aarch64-apple-ios`).
3. CI (`pnpm check` + `pnpm lint:supply` + `pnpm test:coverage` thresholds + `pnpm test:e2e` with axe + both platform build smokes).
4. Phase 2 start: concurrent fetching (3/2), `app://progress` events, scheduled refresh, OPML import/export.
