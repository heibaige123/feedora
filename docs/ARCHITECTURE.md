# Architecture

Where Feedora's code lives and what keeps the layout from drifting back into a junk drawer. The
non-negotiable rules are in `AGENTS.md`; behaviour and visuals are in `PRODUCT.md` / `DESIGN.md`.

## 1. Bird's-eye view

```
crates/     Rust core, no Tauri:   shared ← {db, feed, article, summary} ← core
src-tauri/  Tauri shell:           commands, platform glue, state
src/        React UI:              app → modules → shared
tests/      unit, shell integration, E2E
scripts/    repo tooling (coverage, rule checks)
docs/       hand-written documentation
brand/      logo masters, generated icon sets, guidelines
public/     Vite static assets (favicons)
```

## 2. Frontend: `src/`

The UI is organised by **product capability**, not by technical role: a capability owns its components,
hooks, types and pure helpers, and cross-cutting code lives in `shared/`.

```
src/
├── app/            composition root — knows every feature, owns nothing else
│   ├── main.tsx    bootstrap, platform classes, store subscription
│   ├── App.tsx     wires modules into the three-pane shell
│   └── shell/      window chrome: layout, separators, shortcut sheet, viewport hooks, menu
├── modules/
│   ├── library/    sidebar, article list, selection, fetching (components, hooks, model)
│   ├── reader/     reading pane + body-document pipeline (components, lib: readerDocument,
│   │               readerCopy, readerImages, readerKeys, readerLinkTip, codeBlocks, highlight,
│   │               highlightRuntime, highlightLanguages, diagrams, diagramRuntime, preview)
│   ├── feeds/      subscribe and edit (components, lib/feedIcon, model/addFeed)
│   ├── taxonomy/   groups and tags (components: pickers, hooks: useTaxonomy, useTaxonomyDraft,
│   │               lib: normalisation, merge, toggle)
│   ├── settings/   settings dialog and panels, license notice (components, model)
│   ├── transfer/   OPML / backup / restore
│   └── <module>/index.ts   public surface — the only cross-module entry
├── shared/         no product workflow, safe for anyone to import
│   ├── ui/         shadcn generated primitives (never edit logic)
│   ├── components/ our generic widgets (OverlayScroll, dialogs)
│   ├── api/        bindings.ts (generated), api.ts, ipc.ts
│   ├── stores/     global singletons: preferences, feedIcons
│   ├── i18n/       dictionaries + translate/useI18n
│   └── lib/        pure helpers: format, layout, selection, open, platform…
└── styles.css      design tokens + unlayered shell overrides
```

### Module anatomy

| Folder | Holds |
| --- | --- |
| `components/` | React components that render this capability |
| `hooks/` | stateful behaviour (fetching, effects, derived state) |
| `model/` | types and state machines with no React import |
| `lib/` | pure functions that belong to this capability (may import `shared/lib`) |
| `index.ts` | the only entry other modules and `app` may import |

A module with no external consumers gets an `index.ts` as soon as one appears. This layout exists because
the "components / hooks / utils" split scatters one capability across three folders; here the blast radius
of a change stays inside one directory, and `index.ts` is the real contract between capabilities.

### Import rules

1. `app → modules → shared` only; `shared` never imports `modules` or `app`.
2. A module imports another module through `@/modules/<name>`, never through its internals.
3. Inside one module, siblings use relative paths (`./`, `../model/…`) or the same module's `@/…`; the rest
   uses the `@/` alias.
4. `shared/ui/**` is generated: no business logic, no product copy.
5. No SQL, no feed `fetch()`, no Tauri IPC outside `shared/api` — the UI reaches Rust only through
   `shared/api/api.ts`. The HTTP plugin is reachable only from `shared/api/http.ts`, which is also the
   only file where a bare `fetch(` is allowed (`renderer/http-import`, `renderer/no-fetch`).

Rules 1–5 are machine-checked where deterministic (layers, cross-module entry, Tauri IPC, SQL) by
`scripts/check-rules.ts`, run by `pnpm lint`.

Deliberate cross-module dependencies, kept small: `library → feeds` (FeedIcon), `reader → library`
(`UseLibrary`), `feeds → taxonomy` (pickers + draft hook), `settings → transfer` (backup/import).

## 3. Backend: `crates/` and `src-tauri/`

```
crates/
├── shared/    AppError, ids, time, url, text, base64 — no I/O
├── db/        the only crate allowed to write SQL
│   ├── migrations/  immutable, checksum-verified
│   ├── src/repo/    one module per aggregate; articles/ splits read/write, evicted.rs is the
│   │                deletion memory the schema's cascades cannot keep
│   └── src/backup.rs  inspect a snapshot file, copy one into the live connection
├── feed/      HTTP client, SSRF guard (address policy at DNS time via pkix-net-guard,
│              plus a literal pre-check), discovery, parsing, favicon fetching
├── article/   body extraction and sanitising
├── summary/   extractive summarizer (TextRank); plain text in, sentences out, no db
├── core/      services: subscribe, refresh (fetch/store), taxonomy, opml, icons, storage,
│              backup (where snapshots live, which are restorable), summary cache, body
│              fetch, types
└── api/       loopback HTTP surface for local agents (axum), no Tauri, no SQL
src-tauri/
├── src/lib.rs       builder, binding export, event loop
├── src/state.rs     managed app state
├── src/logging.rs   release log file in the app data directory
├── src/tray.rs      tray preferences + the pure (config, unread) → title/tooltip render
├── src/commands/    IPC surface, one file per domain
├── src/platform/    window, menu, tray status item, events, agent API startup — OS glue only
├── capabilities/    minimal allowlist; the http plugin is scoped to zero URLs
└── tauri.conf.json
```

`feedora-summary` is the only crate with no `feedora-*` dependency at all: it takes a title and plain
text and returns sentences, so the algorithm is testable without a database, a network or a Tauri
runtime. The cache and the "is this digest still valid" decision live in `crates/core/src/summary.rs`.

`jieba-rs` embeds its dictionary (~5 MB, decompressed at compile time), which is why the bundle is
about 4 MiB larger; that is the price of Chinese word segmentation with no model file, no download and
no runtime service. The dictionary is built lazily behind a `OnceLock` and warmed on a background
thread at startup (`feedora_summary::warm_up`), so the first article open never pays for it.

SQL only in `crates/db`, business policy only in `crates/core`, `crates/*` never depend on `tauri`, IPC
arguments validated on the Rust side (`AGENTS.md` §4).

`crates/db/migrations/001_init.sql` is the whole schema: the pre-release 001–009 chain was squashed
before the first release, so there is no upgrade path to carry and nothing older to migrate from.
Every later change adds a numbered file; the baseline stays frozen and checksum-verified.
`002_compress_bodies.sql` rebuilds `article_contents`, and the row rewrite SQL cannot do (gzip) is
attached to that version as a Rust step (`Migration::after`), so the conversion commits or rolls back
together with the version row. `003_evicted_entries.sql` adds the memory a cascade delete cannot keep:
the (feed, entry key) pairs eviction removed, read by `repo/evicted.rs` so a refresh does not store
the same articles again. Retention is a parameter the core passes in. `004_reading_position.sql` puts
`last_opened_at` and `scroll_ratio` on `reading_states` rather than on `articles`: a position is
something the reader did, it cascades with the article, and eviction reads the same row it already
joins for `is_starred`.

### Article bodies: one detail, two phases

A feed either carries the whole article (stored as `article_contents.source='feed'`) or only a teaser.
When it carries only a teaser, the body has to come from the article page — a network round trip plus a
readability pass — and that is far too slow to sit between a click and a rendered article.

- **The detail never waits.** `Core::get_article` is a database read (no network) that sets
  `body_pending`; the reader paints the feed's excerpt at once.
- **The fetch is a separate task.** `article_get` spawns `Core::ensure_body` when `body_pending` is set;
  `articles_prefetch_bodies` does the same for the rows below the selection. Both return immediately.
- **The window is told, not asked.** `Core::observe_bodies` fires a `BodyEvent`; `src-tauri` relays it as
  `feedora://article-body` (`{articleId, stored}`) and the renderer either refetches the open article or
  drops it from its detail cache.
- **The policy lives in `crates/core/src/body.rs`**: an 8 s page budget (`FeedClient::fetch_page`, an
  order of magnitude below a feed's 120 s), hosts whose HTML is a login wall (x.com/twitter.com) skipped
  outright, one fetch per article at a time, and a widening backoff — 10 min, 1 h, then a day — recorded
  in `article_body_attempts` so a page that yields nothing is not refetched on every open. A stored body
  is `source='readability'` and clears the attempts row.
- **Agents await it.** `Core::get_article_with_body` fetches first, because an HTTP caller has no window to
  receive the event; `GET /api/articles/{id}` keeps its old synchronous contract.

The body itself is stored gzipped: `article_contents.body` is a BLOB and `encoding` says how to read it
(`crates/db/src/content.rs` is the only module that knows the difference). Sanitised HTML compresses about
4x, which is what turns the 200 MB cap from roughly ten thousand articles into thirty thousand. The codec
stays inside `crates/db` on purpose — `article_summaries.content_hash` is `sha256(html)`, so a caller that
saw the stored bytes instead of the text would invalidate every cached summary on every open.

A release build has no console, so `src/logging.rs` writes `feedora.<date>.log` to `<app data>/logs`
(daily rotation, five files kept) and a debug build logs to the terminal instead. The file stays on the
device: it is the only diagnostic trail for a fetch that failed on someone else's machine.

### Agent access (`crates/api`)

No MCP server: the transport is a loopback HTTP API that a skill (`skills/feedora-assistant/`)
teaches agents to call. The crate holds routing, request validation, the auth middleware and the
lazy-listener lifecycle; it calls the same `feedora_core` services the Tauri commands call, so no
policy is duplicated and no SQL appears outside `crates/db`.

```
~/.feedora/token          created once (0600); Bearer credential
~/.feedora/wake           the agent writes a new value to ask for a listener
~/.feedora/endpoint.json  {"port", "version"} only while listening
```

- **Lazy lifecycle.** `ApiServer::run` polls the wake marker; a new value binds `127.0.0.1:4710`
  (or an ephemeral port when taken, logged as a warning), publishes `endpoint.json`, and closes both
  again after 15 minutes without an authenticated request. `start` clears a stale `endpoint.json`
  left by a crash, so the file never advertises a dead port. An app nobody talks to exposes no port.
- **Authorization.** Every request needs a loopback `Host`, no `Origin`/`Sec-Fetch-Site: cross-site`,
  and `Authorization: Bearer <token>`; there is no CORS and no anonymous endpoint.
- **Request bodies** use `#[serde(deny_unknown_fields)]` like IPC, and ids/URLs go through the same
  validators as the commands (`feedora_shared::validate_id`, `feedora_core::validate_input`).
- **Scope.** Feeds, groups, tags, articles (list/detail/read/star/mark-all), OPML, counts. Backup,
  settings and the web preview stay UI-only; `crates/api` never writes files outside the agent dir.

Tests: `crates/api/tests/http.rs` drives the router with `tower::oneshot` (no socket),
`crates/api/tests/lazy.rs` owns the wake/idle lifecycle over a real socket, and
`crates/api/tests/skill_handshake.rs` runs the shipped Python skill against a live listener
(skipped when `python3` is absent).

### Menu bar badge (desktop only)

`src/tray.rs` holds the rules and `src/platform/tray.rs` the AppKit/GTK glue; both sit behind
`#[cfg(desktop)]` except the model, which the IPC command compiles everywhere and which is unit-tested
without an event loop. The status item is built once at setup; every update is a `set_title` /
`set_tooltip` on that instance (the icon itself never changes, so no image is regenerated per count).

- **The count is Rust's.** `Core` exposes a single `observe_changes` listener that fires after a write has
  committed (`ingest`, `set_read`, `mark_all_read`, `remove_feed`, eviction, purge). The shell turns it
  into one debounced (150 ms) `counts()` read and rewrites the title. The renderer never sends a number,
  so an agent's write, a failed refresh or a purge cannot leave a stale badge behind.
- **The UI owns the copy and the switches.** `tray_configure` carries booleans, the click behaviour and
  seven localized labels; Rust validates them and applies them to the item handles. The renderer's
  preferences store is the single persisted source.
- **Desktop only.** Mobile compiles the model and a no-op command; `tauri::tray` is not available there.
  Windows has no title, so the count is the tooltip; Linux may or may not render the title.
- **Asset.** `src-tauri/icons/tray-icon.png` is the coloured app tile (cream page, ink arcs, clay dot)
  cropped from `brand/svg/app-icon.svg` and rasterized to 36px (18pt @2x) with a transparent background;
  it is **not** a template image, so the brand keeps its one accent colour in the menu bar. Quick Look
  output is not usable because it paints white behind the SVG.
- **Close parks the session.** While the icon is visible, `CloseRequested` hides the window instead of
  destroying it (`platform/window.rs`), the tray reopens it, and macOS `RunEvent::Reopen` maps a dock
  click to the same function. With the icon switched off the window closes the app as before.
- **Destructive actions round-trip through the UI.** "Mark all as read" sets a pending flag and emits
  `feedora://tray-mark-all-read`; the window shows the confirmation. A tray refresh runs
  `core.refresh_all()` and emits `feedora://library-changed` so the list reloads from the database.

## 4. Tests

```
tests/src/         vitest, mirrors src/
tests/src-tauri/   shell integration (bindings drift, IPC validation)
tests/e2e/         playwright on a production build with a fake Tauri core
  support/         harness, fixtures, in-memory fake backend
  shell/ library/ reader/ feeds/ settings/
crates/*/tests/    Rust integration tests
crates/*/src/**    Rust unit tests beside the code (private access)
```

`tests/src/**` is the only glob vitest collects; `tests/e2e/**` is playwright's `testDir`. Test rules are in
`AGENTS.md` §8.

### How long the suites take

Measured on a 12-core M2 Max with warm caches; the numbers are the reason for the levers beside them, not a
promise about another machine.

| Run | Time | What decides it |
| --- | --- | --- |
| `vitest run` | 0.9s warm / 2.9s cold | cold means the transform cache in `node_modules/.vitest-cache` was empty |
| `cargo test --workspace` | 3.7s warm, 7s after a `crates/core` edit | dependencies build optimised in dev (`[profile.dev.package."*"]`), which is what the storage fixtures need |
| `pnpm check` | 5.3s warm, 15.5s after a Rust edit | the four steps run concurrently (`scripts/check.ts`) |
| `pnpm test:e2e` | 27s | one worker per core; a boot costs ~0.3s of it |
| `pnpm test:e2e:smoke` | 10s | 25 `@smoke` tests, one per pane, dialog and write path; setup is half of it |

Two thirds of the e2e run is the tests themselves, spread over every core, so raising workers past the core
count makes it slower (16 workers: 36s) and shortening a spec that already runs in 300ms does not move the
wall clock. What does: `scripts/e2e/build.ts` skipping `vite build` when `dist/` matches its inputs, and waits
that watch a real signal (`expect.poll`, `page.clock.runFor`, `nextFrame`) instead of a fixed sleep.

Past a certain point the remaining time is the *number* of tests, not their speed, and the only lever left is
running fewer: the push hook runs the smoke tier, and the full suite is `pnpm test:e2e` or
`FEEDORA_PUSH_FULL=1 git push`.

## 5. Generated and configured files

| Path | Produced by | Notes |
| --- | --- | --- |
| `src/shared/api/bindings.ts` | tauri-specta (`export_bindings`) | never hand-edit; debug builds rewrite it, `tests/src-tauri/bindings.rs` fails on drift |
| `src/shared/ui/**` | `shadcn add` with `components.json` aliases | excluded from oxlint/oxfmt, still typechecked |
| `src-tauri/gen/**` | Tauri | generated ACL schemas |
| `.oxfmtrc.json` → `sortTailwindcss` | oxfmt | sorts classes using `src/styles.css`; `functions: cn, cva` |
| `.oxlintrc.json` → `jsPlugins` | oxlint-tailwindcss | validates classes against the same stylesheet |
| `.oxlintrc.json` → `plugins` | oxlint built-in | the field replaces the default set, so `typescript`/`unicorn`/`oxc` are listed again; `react` is on only for `react/no-danger` |
| `scripts/check-rules.ts` | `pnpm lint` | repo-wide rules a per-file linter cannot see (layers, SQL, crate edges, iframe, icons, i18n, CSP, capabilities, versions) |

`pnpm lint` / `pnpm format` take no path arguments, so the `ignorePatterns` in `.oxlintrc.json` /
`.oxfmtrc.json` are the only definition of what they cover (oxlint does not read `.gitignore`, oxfmt does).
`components.json` aliases point at the shared layer: `components → @/shared/components`,
`ui → @/shared/ui`, `lib`/`utils → @/shared/lib`, `hooks → @/shared/hooks`.

## 6. Adding code: where does it go?

| You are adding | Put it in |
| --- | --- |
| a pane, dialog or row a capability owns | `modules/<capability>/components/` |
| fetching / effects / derived state | `modules/<capability>/hooks/` |
| a type or state machine with no React | `modules/<capability>/model/` |
| a pure helper used by one capability | `modules/<capability>/lib/` |
| a pure helper used by two or more layers | `shared/lib/` |
| a global singleton (persisted state) | `shared/stores/<name>/` (`index.ts` + `store.ts`) |
| a generic widget with no product meaning | `shared/components/` |
| a shadcn primitive | `shared/ui/` via the CLI only |
| translation keys | `shared/i18n/zh/ui.ts`, then `en/ui.ts` |
| an IPC call | `shared/api/api.ts` + a command in `src-tauri/src/commands/` |
| business policy | `crates/core` (not the repository layer) |
| SQL | `crates/db/src/repo/<aggregate>.rs` only |

A new folder at the top of `src/` is an architecture decision — record it here and in `AGENTS.md`, not just
in the diff.
