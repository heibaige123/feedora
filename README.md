# Feedora

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A quiet, local-first RSS reader. No account, no cloud sync, no telemetry: your
subscriptions and reading state live in a SQLite file on your machine.

Built with **Tauri 2** (desktop + mobile shell), **React 19** (web UI), and a
**Rust** core. One codebase targets macOS, Windows, Linux, iOS, and Android.

> Status: early development (Phase 1). The core reading loop works end to end;
> packaging, scheduling, and mobile polish are still in progress. CI workflows
> are parked as `.yml.disabled` and will be enabled once the project stabilizes.

## Features

- **Subscribe from a site URL** — discovers RSS / Atom / JSON Feed links, with a
  common-path probe when a site hides them.
- **Safe fetching** — conditional requests (ETag / Last-Modified), timeouts and
  size caps, and SSRF protection applied to DNS resolution and every redirect hop.
- **Three-pane reading** — groups and tags in the sidebar, a dense article list,
  and a 44rem reading column.
- **Reader** — sanitized article bodies in a sandboxed iframe, syntax highlighting,
  and an optional in-app web preview for pages that refuse to be framed.
- **Organize** — one group per feed, many-to-many tags, drag ordering, and
  right-click management menus.
- **Read state** — read/unread, starred, and per-view filters.
- **Data in and out** — OPML import/export and `VACUUM INTO` database backups.
- **Make it yours** — light/dark/system theme, list density, code wrapping, and
  interval-based auto refresh.
- **English and Chinese UI**, following the system language by default.

## Stack

| Layer    | Choice                                                                 |
| -------- | ---------------------------------------------------------------------- |
| Shell    | Tauri 2, tauri-specta typed IPC                                        |
| UI       | React 19, Vite, Tailwind CSS 4, Base UI primitives, shadcn/ui sources  |
| Core     | Rust workspace (`shared`, `db`, `feed`, `article`, `core`, `agent`)    |
| Storage  | SQLite via rusqlite (bundled), forward-only migrations                 |
| Testing  | cargo test, vitest, Playwright (renderer E2E)                          |

## Requirements

- Node.js **24+** and pnpm **12+**
- Rust **1.90+** (edition 2024) with the platform Tauri prerequisites
- macOS: Xcode command line tools; Linux: WebKitGTK and related packages;
  Windows: MSVC build tools and WebView2
- iOS builds need Xcode; Android builds need the Android SDK/NDK

## Getting started

```bash
pnpm install
pnpm dev          # tauri dev: Vite HMR + Rust hot restart
pnpm build        # production build for the current platform
```

Useful checks:

```bash
pnpm check         # typecheck + lint + format check + unit tests
pnpm lint:rules    # architecture/security/dependency constraints (also inside pnpm lint)
pnpm test          # cargo test --workspace + vitest
pnpm test:e2e      # Playwright against the Vite dev server (fake Tauri core)
pnpm test:coverage # cargo llvm-cov + vitest coverage
pnpm lint:supply   # cargo deny (licenses, TLS backends, sources)
```

## Layout

```
crates/        Rust core: shared ← {db, feed, article} ← core ← {agent, src-tauri}
src/           React UI (app / modules / shared, see docs/ARCHITECTURE.md)
src-tauri/     Tauri shell: commands, platform (window/menu/events), capabilities
tests/         frontend unit tests, shell integration tests, E2E suites
docs/          ARCHITECTURE.md (layout), DESIGN.md (visual system), PRODUCT.md (product facts)
.agents/       project-local agent skills (vendored, see docs/THIRD_PARTY.md)
```

## Architecture notes

- SQL lives only in `crates/db`; business rules (dedupe, backoff, read state,
  body fallback) live in `crates/core`.
- Only `src-tauri` depends on `tauri`; other crates stay framework-free.
- All external input (feed XML/JSON, article HTML, OPML, agent requests) is
  treated as untrusted: strict parsing, allowlist sanitization, and explicit IPC
  validation.
- Article bodies render in a sandboxed `iframe` without `allow-scripts`; external
  links are handed to the platform opener through the host window.
- IPC types are generated from Rust by tauri-specta into `src/shared/api/bindings.ts`.

## Internationalization

The Chinese dictionary (`src/shared/i18n/zh/ui.ts`) is the single source of UI keys; the
English dictionary follows it through `Record<keyof typeof zhUi, string>`, so a
missing translation fails type checking. Error messages stay in English and are
shown verbatim.

## Contributing

The project follows `AGENTS.md` at the repository root: read it before changing
code, and run `pnpm check` before opening a pull request.

## License

MIT. See [LICENSE](LICENSE) and [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md) for the
vendored agent skills.
