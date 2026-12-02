# Architecture

How Feedora is laid out, and the rules that keep the layout from drifting back into a junk drawer.
This file describes **where code lives**; `AGENTS.md` holds the non-negotiable rules and
`docs/PRODUCT.md` / `docs/DESIGN.md` hold behaviour and visuals.

## 1. Bird's-eye view

```
crates/          Rust core (no Tauri): shared ← {db, feed, article} ← core
src-tauri/       Tauri shell: commands, platform glue, state
src/             React UI (app / modules / shared)
tests/           frontend unit, shell integration, E2E
docs/            hand-written documentation
scripts/         repo tooling (coverage, rule checks)
```

The dependency direction never reverses:

```
React  src/app → src/modules → src/shared
Rust   crates/core → {crates/db, crates/feed, crates/article} → crates/shared
       src-tauri → crates/core
```

## 2. Frontend: `src/`

The UI is organised by **product capability**, not by technical role. A capability owns its
components, hooks, types and pure helpers; cross-cutting code lives in `shared/`.

```
src/
├── app/                        composition root — knows every feature, owns nothing else
│   ├── main.tsx                React bootstrap, platform classes, store subscription
│   ├── App.tsx                 wires the modules into the three-pane shell
│   └── shell/                  window chrome: layout, separators, shortcut sheet,
│                               heading, viewport/width hooks, menu command
├── modules/
│   ├── library/                sidebar + article list + selection + fetching
│   │   ├── components/         Sidebar*, ArticleList*
│   │   ├── hooks/              useLibrary, useReading, useRefresh, useAutoRefresh
│   │   └── model/              libraryTypes.ts
│   ├── reader/                 reading pane and the body-document pipeline
│   │   ├── components/         Reader*, ImageLightbox
│   │   └── lib/                readerDocument, readerCopy, readerImages, readerKeys,
│   │                           readerLinkTip, codeBlocks, highlight, preview
│   ├── feeds/                  subscribing and editing feeds
│   │   ├── components/         AddFeed*, FeedEditDialog, FeedIcon
│   │   ├── lib/                feedIcon (initials + palette)
│   │   └── model/              addFeed (dialog state machine)
│   ├── taxonomy/               groups and tags
│   │   ├── components/         GroupPicker, TagPicker, LibraryDialogs
│   │   ├── hooks/              useTaxonomy, useTaxonomyDraft
│   │   └── lib/                taxonomy (name normalisation, merge, toggle)
│   ├── settings/               settings dialog and panels
│   ├── transfer/               OPML / backup / restore
│   └── <module>/index.ts       public surface (only cross-module imports land here)
├── shared/                     no product workflow, safe for anyone to import
│   ├── ui/                     shadcn generated primitives (do not edit logic)
│   ├── components/             our own generic widgets (OverlayScroll, dialogs)
│   ├── api/                    bindings.ts (generated), api.ts, ipc.ts
│   ├── stores/                 global singletons: preferences, feedIcons
│   ├── i18n/                   dictionaries + translate/useI18n
│   └── lib/                    pure helpers: format, layout, selection, open, platform…
└── styles.css                  design tokens + unlayered shell overrides
```

### Module anatomy

| Folder        | Holds                                                                   |
| ------------- | ----------------------------------------------------------------------- |
| `components/` | React components that render this capability                            |
| `hooks/`      | stateful behaviour (fetching, effects, derived state)                   |
| `model/`      | types and state machines with no React import                           |
| `lib/`        | pure functions that belong to this capability (may import `shared/lib`) |
| `index.ts`    | the only entry point other modules / `app` may import                   |

A module that has no external consumers yet still gets an `index.ts` as soon as one appears.

### Import rules

1. `app → modules → shared` only. `shared` never imports `modules` or `app`.
2. A module imports another module **through `@/modules/<name>`**, never through its
   `components/` / `hooks/` internals.
3. Inside one module, siblings use relative paths (`./`, `../model/…`) or the same module's
   `@/modules/<name>/…`; everything else uses the `@/` alias.
4. `shared/ui/**` is generated: no business logic, no product copy.
5. No SQL, no `fetch()` of feeds, no Tauri IPC outside `shared/api` — UI talks to Rust only through
   `shared/api/api.ts`.

Rules 1–5 are machine-checked where deterministic (layers, cross-module entry, Tauri IPC, SQL) by
`scripts/check-rules.ts`, run by `pnpm lint`.

Known cross-module dependencies (kept deliberately small):

```
library → feeds (FeedIcon)
reader  → library (UseLibrary type)
feeds   → taxonomy (pickers + draft hook)
settings→ transfer (backup/import actions)
```

### Why not "components / hooks / utils"

That split scatters one capability across three folders and turns every change into a hunt.
The per-capability layout keeps the blast radius inside one directory and gives `index.ts` a real
job: it is the contract between capabilities.

## 3. Backend: `crates/` and `src-tauri/`

```
crates/
├── shared/     AppError, ids, time, url, text, base64 — no I/O
├── db/         the only crate allowed to write SQL
│   ├── migrations/   immutable, checksum-verified
│   └── src/repo/     one module per aggregate; articles/ splits read/write
├── feed/       HTTP client, SSRF guard, discovery, parsing, favicon fetching
├── article/    body extraction and sanitising
└── core/       application services: subscribe, refresh (fetch/store), taxonomy,
                opml, icons, types
src-tauri/
├── src/
│   ├── lib.rs        builder, binding export, event loop
│   ├── state.rs      managed app state
│   ├── commands/     IPC surface, one file per domain
│   └── platform/     window, menu, events — OS glue only
├── capabilities/     minimal allowlist (default only)
└── tauri.conf.json
```

Rules (see `AGENTS.md` §4): SQL only in `crates/db`; business policy only in `crates/core`;
`crates/*` never depend on `tauri`; IPC arguments validated on the Rust side.

## 4. Tests

```
tests/
├── src/                  vitest, mirrors src/ (shared/lib, modules/reader/lib, …)
├── src-tauri/            shell integration tests (bindings drift, IPC validation)
├── e2e/                  playwright on the Vite dev server with a fake Tauri core
│   ├── support/          harness, fixtures, in-memory fake-backend
│   ├── shell/            layout, dividers, topbar, mobile, locale, contrast, a11y, keyboard
│   ├── library/          sidebar, list, groups, taxonomy picker, refresh, scroll, empty
│   ├── reader/           reader body, image zoom, link tip, selection
│   ├── feeds/            add feed
│   └── settings/         settings dialog
crates/*/tests/           Rust integration tests
crates/*/src/**           Rust unit tests beside the code (private access)
```

`tests/src/**` is the only glob vitest collects; e2e specs live under `tests/e2e/**` and are
found by playwright's `testDir`.

## 5. Generated and configured files

| Path                                | Produced by                                 | Notes                                                                                                                            |
| ----------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `src/shared/api/bindings.ts`        | tauri-specta (`export_bindings`)            | never hand-edit; debug builds rewrite it, `tests/src-tauri/bindings.rs` fails on drift                                           |
| `src/shared/ui/**`                  | `shadcn add` with `components.json` aliases | excluded from oxlint/oxfmt, still typechecked                                                                                    |
| `src-tauri/gen/**`                  | Tauri                                       | generated ACL schemas                                                                                                            |
| `.oxfmtrc.json` → `sortTailwindcss` | oxfmt                                       | sorts utility classes using `src/styles.css`; `functions: cn, cva`; `src/shared/ui` stays excluded                               |
| `.oxlintrc.json` → `jsPlugins`      | oxlint-tailwindcss                          | validates classes against the same stylesheet: unknown/deprecated/conflicting are errors, shorthand/canonical hints are warnings |
| `scripts/check-rules.ts`            | repo script, run by `pnpm lint`             | machine-checks the prose rules: import layers, SQL placement, crate dependencies, icons/i18n, CSP, capabilities, exact versions |

`components.json` aliases point at the shared layer:

```
components → @/shared/components     ui → @/shared/ui
lib        → @/shared/lib            utils → @/shared/lib/utils
hooks      → @/shared/hooks
```

## 6. Adding code: where does it go?

| You are adding                                      | Put it in                                                         |
| --------------------------------------------------- | ----------------------------------------------------------------- |
| a new pane, dialog or row that a capability owns    | `modules/<capability>/components/`                                |
| fetching / effects / derived state for a capability | `modules/<capability>/hooks/`                                     |
| a type or state machine with no React               | `modules/<capability>/model/`                                     |
| a pure helper used by one capability                | `modules/<capability>/lib/`                                       |
| a pure helper used by two or more layers            | `shared/lib/`                                                     |
| a global singleton (persisted state)                | `shared/stores/<name>/` with `index.ts` + `store.ts`              |
| a generic widget with no product meaning            | `shared/components/`                                              |
| a shadcn primitive                                  | `shared/ui/` via the CLI only                                     |
| translation keys                                    | `shared/i18n/zh/ui.ts` (then `en/ui.ts`)                          |
| an IPC call                                         | `shared/api/api.ts` + a Rust command in `src-tauri/src/commands/` |
| business policy                                     | `crates/core` (not the repository layer)                          |
| SQL                                                 | `crates/db/src/repo/<aggregate>.rs` only                          |

If a change needs a new folder at the top of `src/`, that is an architecture decision — record it
here and in `AGENTS.md`, not just in the diff.
