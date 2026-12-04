<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/heibaige123/feedora/main/brand/svg/lockup-horizontal-reversed.svg">
    <img src="https://raw.githubusercontent.com/heibaige123/feedora/main/brand/svg/lockup-horizontal.svg" alt="Feedora" width="260">
  </picture>
</p>

<p align="center">
  A quiet, local-first RSS reader. <strong>No account, no cloud sync, no telemetry.</strong>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4a4a4a.svg" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux%20%7C%20iOS%20%7C%20Android-4a4a4a" alt="macOS, Windows, Linux, iOS and Android">
  <img src="https://img.shields.io/badge/Tauri%202%20%C2%B7%20React%2019%20%C2%B7%20Rust-a55c2b" alt="Tauri 2, React 19, Rust">
</p>

<p align="center">
  <img src="docs/screenshots/desktop.png" alt="Feedora's three-pane reader: groups and feeds on the left, a dense article list in the middle, and a sanitized article with its on-device summary and the section rail on the right" width="100%">
</p>

Your subscriptions and reading state live in **one SQLite file on your machine**. No sign-up, no sync server,
no recommendation feed: a reader that shows what you asked for and then gets out of the way.

Built as **Tauri 2** shell + **React 19** UI + **Rust** core, so the same codebase runs as a native desktop app
on macOS, Windows and Linux, and as a mobile app on iOS and Android.

> Status: Phase 1 wrap-up. The core reading loop works end to end; packaging, scheduling and mobile polish are
> in progress. The gate that runs on every push is the local `pre-push` hook (`pnpm check` + Playwright);
> GitHub Actions is manual on purpose — run **CI** from the Actions tab, tick `full` for `cargo deny` and
> coverage — and installers are built only from the manual `Release (manual)` workflow.

## Features

- **Subscribe from a site URL** — RSS / Atom / JSON Feed discovery, with a common-path probe.
- **Safe fetching** — ETag / Last-Modified, timeouts, size caps, and SSRF protection at DNS resolution and on
  every redirect hop.
- **Three-pane reading** — groups and tags in the sidebar, a dense list, a 44rem reading column. Keyboard-first
  (`j` / `k`, `?`), with a progress rail, the heading list and a to-top glyph.
- **Reader** — sanitized bodies in a sandboxed iframe, syntax highlighting, Mermaid diagrams drawn by the app,
  and an image overlay with wheel/pinch zoom and pan.
- **The whole article, not the teaser** — when a feed ships only an excerpt, Rust fetches and extracts the page;
  a failed page backs off instead of re-timing out on every open. An optional extractive summary sits above the
  body, computed on the device with no model and no network.
- **Organize and keep state** — one group and many tags per feed, drag ordering, read/unread/starred, per-view
  filters, OPML import/export, restorable `VACUUM INTO` backups.
- **Storage that trims itself** — a size cap evicts the oldest unstarred articles first, starred ones never go,
  and **Clear now** empties everything the cap is allowed to touch.
- **A badge, not a window** — on macOS a menu-bar item carries the unread count, Refresh All and Mark All as Read;
  closing the window hides it instead of quitting.
- **Make it yours** — light/dark/system, list density, code wrapping, interval auto refresh, English and Chinese
  UI.
- **Agent-friendly by design** — reads and writes go through a token-guarded loopback API, never raw SQL.

## Screenshots

<p align="center">
  <img src="docs/screenshots/desktop-dark.png" alt="Dark mode mid-article: the outline rail, reading progress and syntax-highlighted code" width="100%">
</p>

<p align="center">
  <img src="docs/screenshots/settings.png" alt="Settings dialog: theme, list density and language, all stored on the device" width="100%">
</p>

<table align="center">
  <tr>
    <td><img src="docs/screenshots/mobile-list.png" alt="Phone layout: the article list" width="330"></td>
    <td><img src="docs/screenshots/mobile.png" alt="Phone layout: the reader" width="330"></td>
  </tr>
  <tr>
    <td align="center">iOS / Android list</td>
    <td align="center">iOS / Android reader</td>
  </tr>
</table>

The screenshots come from the real UI running against an in-memory demo backend, so they never expose a real
library. Regenerate them with `pnpm screenshots`.

## Requirements

- Node.js **24+** and pnpm **12+**; Rust **1.90+** (edition 2024) with the platform Tauri prerequisites
  (Xcode CLI tools on macOS, WebKitGTK on Linux, MSVC + WebView2 on Windows). iOS needs Xcode; Android needs the
  Android SDK/NDK.

## Getting started

```bash
pnpm install
pnpm dev          # tauri dev: Vite HMR + Rust hot restart
pnpm build        # production build for the current platform
```

Checks (see `AGENTS.md` §3 for the full list):

```bash
pnpm check         # typecheck + lint + format check + unit tests
pnpm test:e2e      # Playwright against a production build (fake Tauri core)
pnpm test:coverage # cargo llvm-cov, per crate against the AGENTS §8 floors
pnpm lint:supply   # cargo deny (licenses, TLS backends, sources)
```

Nothing here runs on a push: Actions minutes belong to the owner and pushes are frequent. `CI` is a manual
dispatch (untick nothing for typecheck/lint/test + Playwright; tick `full` to add `cargo deny` and coverage);
**Release (manual)** is the same gesture for packaging. Run it and pick a platform: it verifies the tree, then
produces the macOS universal, Windows or Linux bundles. Nothing is published; attach the artifacts to a draft
release only by asking for one with a tag.

## Documentation

| File | Contents |
| --- | --- |
| `AGENTS.md` | Rules, commands, module layout constraints, known traps |
| `docs/ARCHITECTURE.md` | Folder layout, layers, import rules, where new code goes |
| `docs/DESIGN.md` | Visual system (`src/styles.css` holds the values) |
| `docs/PRODUCT.md` | Product facts and interaction decisions |
| `docs/THIRD_PARTY.md` | Vendored agent skills |

Read `AGENTS.md` before changing code and run `pnpm check` before opening a pull request.

## License

MIT. See [LICENSE](LICENSE) and [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md) for the vendored agent skills.
