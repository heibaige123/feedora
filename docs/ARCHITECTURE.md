# Architecture

Where Feedora's code lives and what keeps the layout from drifting back into a junk drawer. The
non-negotiable rules are in `AGENTS.md`; behaviour and visuals are in `PRODUCT.md` / `DESIGN.md`.

## 1. Bird's-eye view

```
crates/     Rust core, no Tauri:   shared ← {db, feed, article} ← core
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
   `shared/api/api.ts`.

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
│   └── src/repo/    one module per aggregate; articles/ splits read/write
├── feed/      HTTP client, SSRF guard, discovery, parsing, favicon fetching
├── article/   body extraction and sanitising
├── core/      services: subscribe, refresh (fetch/store), taxonomy, opml, icons, storage, types
└── api/       loopback HTTP surface for local agents (axum), no Tauri, no SQL
src-tauri/
├── src/lib.rs       builder, binding export, event loop
├── src/state.rs     managed app state
├── src/logging.rs   release log file in the app data directory
├── src/commands/    IPC surface, one file per domain
├── src/platform/    window, menu, events, agent API startup — OS glue only
├── capabilities/    minimal allowlist
└── tauri.conf.json
```

SQL only in `crates/db`, business policy only in `crates/core`, `crates/*` never depend on `tauri`, IPC
arguments validated on the Rust side (`AGENTS.md` §4).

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
