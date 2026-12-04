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
pnpm test             # cargo test --workspace + vitest (test:rust, test:web)
pnpm test:watch       # vitest in watch mode, for the loop between commits
pnpm test:coverage    # cargo llvm-cov → target/llvm-cov (separate from target/)
pnpm lint:supply      # cargo deny (needs network for the advisory DB; not part of check)
pnpm test:e2e         # playwright on a production build with a fake Tauri core (full suite)
pnpm test:e2e:smoke   # `--grep @smoke`: one test per pane, dialog and write path
pnpm test:e2e:changed # playwright --only-changed: the specs touched since HEAD
pnpm check            # typecheck + lint + format:check + test, run concurrently
```

`pnpm check` is `scripts/check.ts`: the same steps as before, started together and
line-prefixed, because the old chain spent most of its time with one step done and three
idle. Cargo serialises `lint` and `test:rust` on its build lock by itself.

Run `pnpm check` before committing. **Never claim a check passed unless you ran it.**

`pnpm install` also wires Git hooks through `simple-git-hooks` (configured in `package.json`): pre-commit runs
`pnpm lint-staged` (oxlint/oxfmt on staged files); pre-push runs `scripts/pre-push.ts`, which is **the gate that
runs on every push** — `pnpm check` + the `@smoke` Playwright tier (25 of 190 tests, every pane and dialog once).
`FEEDORA_PUSH_FULL=1` swaps in the whole suite and adds `cargo deny` and `cargo llvm-cov`; that, or a manual
`pnpm test:e2e`, is the only thing that runs the untagged specs. Docs-only and tag-only pushes skip;
`--no-verify` still bypasses everything.

**GitHub Actions is on demand, by decision** (`.github/workflows/ci.yml` is `workflow_dispatch` only, no push
or pull_request trigger): the repository is pushed often and the minutes are the owner's. A manual run does
typecheck/lint/test + the full Playwright suite; tick `full` to add `cargo deny` and `cargo llvm-cov`. So the
local hook, not CI, is what stands between a broken tree and `main` — and CI remains authoritative only when
it is asked to run. `release.yml` is manual for the same reason.

## 4. Architecture red lines (non-negotiable)

1. **SQL exists only in `crates/db`** — never frontend, `src-tauri` commands, `crates/core`, or agents.
2. Dependency direction: `shared ← {db, feed, article, summary} ← core ← {agent, api, src-tauri}`; reverse edges rejected. `summary` is pure text (no db, no tauri) so the algorithm stays testable on its own.
3. **Business decisions never live in the repository layer**: dedupe, backoff, filtering, read policy and
   body fallback chains belong in `crates/core`.
4. The frontend never touches SQLite or fetches feeds: Tauri command → `crates/core`, always.
   `tauri-plugin-http` is registered but scoped to **zero** URLs (`capabilities/default.json`), reached only
   through `src/shared/api/http.ts`, and never used for a feed, an article page, or any other
   user/site-supplied URL: the plugin builds its own reqwest client, which cannot carry the address policy
   of `crates/feed`. Opening an origin there is a decision to record here first, not a scope edit alone.
5. `crates/*` must not depend on `tauri`; only `src-tauri` may `use tauri::*`.
6. All external content (feed XML/JSON, article HTML, OPML, backups, agent input) is **untrusted**.
7. Inside a transaction only DB calls are allowed; no network/file/timers.
8. Tauri capabilities are a minimal allowlist: new plugins/commands update `capabilities/*.json`, and
   every permission is named explicitly. `core:default` is the only allowed core set (it is the minimal
   one the shell needs); wildcards (`*`) and plugin sets (`plugin:*`) are forbidden. A plugin permission
   that carries a scope is written in the object form (`{ "identifier": "http:default", "allow": [] }`),
   and for `http` the scope is the only gate that exists — `plugins.http.scopeRedirects` has to be `true`,
   or a single 302 walks the client out of it.
9. The renderer must not load remote code; CSP always on with `script-src 'self'`. Article bodies live in
   an `iframe sandbox` that **does** carry `allow-scripts`, because a sandbox without it puts the frame in
   "scripting disabled" state and silently drops every listener the parent attaches to that document
   (zoom, copy, link tips, key forwarding, progress — measured in WKWebView 2026-12-02, invisible in
   Chromium). Article code still never runs: the body document pins `script-src 'none'`, and `allow-scripts`
   outside `ReaderBody.tsx` is a violation.
10. **Agents must not touch SQLite**: MCP/CLI go through `crates/core` services; arbitrary SQL is forbidden. The
    agent transport today is the loopback HTTP API in `crates/api` (token-guarded, lazily opened), documented
    for agents in `skills/feedora-assistant/`.
11. IPC arguments are validated on the Rust side (`#[serde(deny_unknown_fields)]` + domain validators);
    frontend zod is UX-level pre-validation only.

## 5. Dependency admission

Every new dependency answers four questions first: does it run on desktop **and** mobile (unsafe or
platform-only code)? what is the size/compile cost? can <200 lines of ours replace it (concurrency limits,
backoff, URL normalisation, globs)? is it maintained?

Locked toolchain — **Rust + Tauri 2 + React 19 + Vite + Tailwind 4 + Base UI + MingCute/Tabler via
unplugin-icons + oxlint/oxfmt + rustfmt/clippy + vitest/cargo test**. No Electron, React Native, Expo,
ESLint, Prettier, turbo, NativeWind.

- **HTTP is one stack.** `reqwest` is pinned to **0.12** in `[workspace.dependencies]`, not 0.13:
  `tauri-plugin-http` 2.x accepts only 0.12, and one HTTP stack in the binary beats a newer release.
  `tauri-plugin-http` is pinned to **2.9.0** — 2.10 needs `tauri ^2.13`, past our `=2.12.7` pin — and runs
  with `default-features = false`, because its defaults add a cookie jar in the app cache dir and a system
  proxy (a proxy resolves names itself, so no address policy sees the real destination). Address policy at
  DNS time, for every client in `crates/feed`, is `pkix-net-guard`: `reqwest-ssrf-guard`, the 0.13 shape of
  the same idea, has no 0.12 release. It filters inside the resolver, which only works while
  `dns_resolver` stays attached and `.no_proxy()` stays on the builder. That crate has no redirect
  policy, so `FeedClient` carries its own `Policy::custom`: every hop is re-checked against
  `ensure_public_url` and the hop limit is ours.

- **Text plumbing is borrowed, not written.** `quick-xml` (feed repair, OPML), `html2text`
  (HTML → plain text, with `TrivialDecorator` so headings stay undecorated), `mime` + `infer`
  (content types, image magic), `base64`/`const-hex`, `parking_lot`/`dashmap` (no poison
  branches, a concurrent in-flight set), `atomic-write-file` (runtime files, icon cache),
  `tower-http` (`TraceLayer` on the agent API), `tempfile` (test scratch dirs) and
  `stop-words` (summarizer lists). Each replaced a hand-rolled copy; keep it that way.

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
  idempotency and tampered checksum (the baseline is the whole schema; no upgrade path ships
  pre-release). Feed fixtures: broken XML, Atom, JSON Feed, missing
  dates, oversized bodies. Sanitizer attack vectors and extraction fixtures. Agent API
  (`crates/api/tests/`): auth/loopback/browser guards, strict bodies and ids, the wake-then-idle
  listener lifecycle (`tower::oneshot` drives the router, no socket).
- Frontend: pure functions and hooks in vitest, cross-component flows in playwright.
- **a11y** (`tests/e2e/shell/a11y.spec.ts`): axe WCAG 2 A/AA over the default three-pane, the settings
  dialog and dark mode. `iframe` is always excluded (site HTML); every case asserts `checkedNodes > 50`,
  because an empty page passes with zero violations.
- **E2E runs against a production build** (`node scripts/e2e/build.ts` + `vite preview` on port 1421), not
  in the Tauri shell: the dev server answers ~250 module requests per page load and every test boots the app,
  so preview halves the run. The build script hashes every input of `vite build` and skips it when `dist/`
  already matches (`FEEDORA_E2E_REBUILD=1` forces it) — a stamp that missed an input would serve the previous
  bundle, so the input list is exhaustive, not a guess. One worker per core: 190 tests measure 48s at half the
  cores and 27s at all of them. `FEEDORA_E2E_DEV=1 pnpm test:e2e` uses the dev server instead (port 1420,
  reuses a running one). `tests/e2e/support/fake-backend.ts` injects
  `__TAURI_INTERNALS__` as an in-memory backend whose command names match `collect_commands![]`, so
  multi-step flows work. Network, SQLite and webview preview belong to `cargo test`. E2E is not part of
  `pnpm check`. Tracing defaults to `on-first-retry`; add `--trace on` to debug a run.
- The `@smoke` tag is the push gate: `test('…', { tag: '@smoke' }, …)` on the one test per pane, dialog and
  write path (25 of 190, ~10s). When a flow gains a new entry point, tag its representative test too — an
  untagged smoke tier silently stops covering the thing it was named after.
- No real-app (WebDriver) layer: `tauri-driver` is Linux/Windows only. Re-adding one means deciding the
  driver story again.
- Coverage targets: `crates/shared` ≥90% lines, other `crates/*` ≥80% lines / 75% branches. `pnpm test:coverage`
  aggregates `cargo llvm-cov --json` per crate (`scripts/coverage/floors.ts`, unit-tested), prints the table
  against those floors and names every crate below them; `--strict` is what exits non-zero. Three crates are
  still under the line (TODO T17 records the gap), so the default run measures and warns.
- Never delete tests or loosen assertions to make things pass; never leave `#[ignore]` on main.

## 9. Documentation

`docs/ARCHITECTURE.md` (layout, layers, import rules), `docs/DESIGN.md` (visual system),
`docs/PRODUCT.md` (product facts), `docs/TRAPS.md` (the full known-traps table), `docs/THIRD_PARTY.md`
(vendored agent skills). Update the matching file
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

The ten below are the ones that bite most often. The rest — 60+ rows of Tauri, WKWebView,
SQLite and Tailwind facts — live in `docs/TRAPS.md`; read it before touching the reader,
the window chrome, or the fake backend.

| Trap | Fact |
| --- | --- |
| Reading `counts` from a paginated article list | `articles_list` returns `counts: null` when `offset > 0` (`crates/core/src/lib.rs`): only the first page pays for the three scalar scans (`counts` no longer carries `perFeed`) |
| `fetch()` in the WebView for feeds | CORS kills it. Fetching is always `reqwest` in Rust; `tauri-plugin-http` answers renderer calls, but its capability allows zero URLs |
| `#[tauri::command]` alone | It must also join `invoke_handler![]` in `src-tauri/src/lib.rs`. Missing it compiles and fails at runtime as `Command xxx not found` (hit 2026-12-01 with all 13) |
| A renamed IPC field passing the whole suite | The fake backend must reject unknown args (`only()` in `tests/e2e/support/fake-backend.ts`): otherwise `tagId` vs `tagIds` typechecks nowhere, e2e stays green and the app dies with `unknown field tagId` (hit 2026-12-02) |
| Changing Rust output types without regenerating bindings | Debug builds rewrite `bindings.ts`; `cargo test -p feedora-app --test bindings` fails on drift. Manual: `UPDATE_BINDINGS=1 cargo test -p feedora-app --test bindings` |
| Writing narrow-screen branches as `max-[767px]:` | Tailwind 4 compiles it to `(width < 767px)`, so at 767 nothing applies. Use `max-md:` / `md:`. The three-pane states are JS (`useViewportWidth` + `lib/layout`'s `SIDEBAR_DRAWER_MAX_WIDTH` / `THREE_PANE_MIN_WIDTH`) and must change together with `ReaderColumn`'s `min-[1080px]:` |
| All shortcuts dead inside the body iframe | keydown does not cross documents. Forward only j/k/?/Esc from a listener the parent attaches to the body document (`src/modules/reader/lib/readerKeys.ts`); that listener only runs because the body sandbox has `allow-scripts` (§4.9). `tests/e2e/shell/keyboard.spec.ts` |
| `os-theme-none` for OverlayScrollbars | Its CSS is `display: none !important` — the thumb vanishes. Use `os-theme-dark` and map `--os-*` to `--scrollbar-*` in an unlayered `.overlay-scroll .os-scrollbar` rule (layered loses to the library's `--os-size: 0`) |
| Assuming SSRF is covered by pre-request validation | The real address appears at DNS time: `pkix_net_guard::GuardedAsyncResolver` must sit on `dns_resolver`, `.no_proxy()` must stay (a proxy resolving names itself disables the policy), and every redirect hop is re-validated by `FeedClient`'s `reqwest::redirect::Policy::custom` (`public_redirects`). A literal address never reaches the resolver, so `ensure_public_url` checks literals itself |
| `tauri-plugin-http` with its default features | The defaults add `cookies` (a jar written to the app cache dir) and `system-proxy`. `default-features = false`, and `plugins.http.scopeRedirects` must be `true` — otherwise one 302 from an allowed host lands the response from a URL the scope denies. `pnpm lint:rules` checks both |
| Editing an applied migration, even a comment | Checksums are verified at startup and startup fails. Migrations are immutable: new migration for schema changes; repair checksums only when the schema is known unchanged |

Full table: `docs/TRAPS.md`.

## 12. Current TODO

Phase 1 done: root config; `crates/shared` + `crates/db` (migrator, `001_init`, repositories); `src/` +
`src-tauri/` skeleton (three-pane shell, CSP, capabilities, shadcn `-b base`); the vertical slice
discover → add → fetch → parse → sanitize → dedupe → store → list / reader / read-starred → web body
fallback; OPML import/export, scheduled refresh and restorable `VACUUM INTO` backups in settings; the
macOS menu-bar status item (unread title from `core.counts()`, tray menu, close-to-tray, four persisted
switches); tauri-specta `bindings.ts` with a drift test; agent access through the lazily-opened
loopback API in `crates/api` plus the `skills/feedora-assistant/` skill.

**The queue is `TODO.md`**, not this section: one item per commit, each carrying its own "done when".
Do not grow a second list here — a stale line in this file is what made the last session rewrite
`TODO.md` first.

Outside the queue, by decision: a mobile `tauri ios` smoke test (the `aarch64-apple-ios` target is
installed; it is the only unexercised platform claim — Android still cannot build locally), and the
release workflow (`.github/workflows/release.yml`) is manual by design — `workflow_dispatch` builds the
macOS, Windows and Linux bundles and doubles as the bundle smoke; never a push or a tag.
