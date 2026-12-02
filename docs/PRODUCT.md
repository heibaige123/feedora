# PRODUCT.md — Feedora

> Product facts, not visual decisions. See `DESIGN.md` and `src/styles.css` for the visual world.
> Created 2026-11-30 (impeccable init).

## One line

Collect what you want to read into a quiet local reader: no nudges, no recommendations, no uploads.

## Users and scenarios

- **Primary user**: myself. Opened during commutes or before bed, scanning unread titles, picking 3–5 for a careful read.
- **Rhythm**: not "scrolling" — 2–4 opens a day, 5–30 minutes each.
- **Environment**: desktop (Mac split screen, window often only 1024–1280px wide); mobile (one hand, standing).
- **Technical background**: can find RSS addresses and accepts sample feeds in empty states, but will not configure more than 2 layers.

## Jobs to be done (by priority)

1. **Add a feed and confirm it actually fetches something** (the biggest current break).
2. Glance at what is new and decide which pieces are worth reading.
3. Read one article quietly, without interruption, popups, or navigation away.
4. Mark read/starred so reading can resume next time.
5. Keep data on my machine, with a way to export it.

## Non-goals

Social, comments, recommendation algorithms, cloud sync, podcast/video playback, server-side fetch proxies, AI inside the app.

## Hard constraints

- **Local-first**: no account, no telemetry; cached content stays readable offline.
- **One UI on both ends**: desktop and mobile share the same React code + the same Rust core (Tauri 2).
- **Fetching and parsing in Rust**: no network requests from the WebView (CORS and security).
- **Article bodies are untrusted**: sanitized, then rendered in an `iframe sandbox` that runs no scripts.
- **Keyboard first (desktop)**: common actions need no mouse.

## Confirmed interaction decisions (2026-11-30)

| Decision | Conclusion | Impact |
| --- | --- | --- |
| First-run screen | **Three-pane skeleton visible immediately**, list in empty state, "+" at the top of the sidebar | No onboarding wizard; empty-state copy must teach the first step |
| Add feed entry | **Modal dialog** with auto-discovery and candidate selection | Needs a dialog state machine (input → discover → candidates → confirm → result) |
| Narrow-window fallback (<1080px) | **Collapse the reader; clicking an article opens full-width reading**, with back to the list | Desktop and mobile share one breakpoint model; the list must carry the "selected" state |
| Article list header | **Feed avatar + name on the left; refresh feed, unread only, and mark all read on the right** | Mark all read is scoped to the current feed/group/tag/view and never spills into the rest of the library; refresh only appears for a single feed |
| Opening an article | **The body area switches to a skeleton immediately**; the previous article's body never stays on screen while `article_get` runs | Clicks feel instant even on large bodies; stale out-of-order responses are ignored |
| Article rows | **Three-line title; when it fills all three lines the summary is replaced by the author** | Long titles stay scannable without pushing the row taller or truncating at two lines |
| Reopening an article | **The last 20 details stay cached, so reopening is synchronous: no skeleton, no `article_get`** | Re-reading something from the list never flashes the reader; mark-read/star patch the header and list without rebuilding the body |
| Reading progress | **A 2px bar at the reader's top edge, plus a right-edge rail with a ring + percentage and one tick per body heading** | A long piece answers "how much is left" and "jump to a section" without leaving the reader; section names appear on hover/focus only, so they never sit on the text |
| Switching a subscription / view | **The list keeps the previous rows until the new page lands; the skeleton only appears once the query has run for 150ms. The reader never shows an "Opening…" copy — its empty state keeps one stable line** | A local query resolves inside a frame, so painting the skeleton or a loading title there is a two-frame flash on every switch |

## What is missing right now (honest list)

- The backend has no `feeds_discover` / `feeds_add`, so the frontend has no working add flow — this is the top priority.
- List and reader only have empty states, no data.
- No runtime feedback channels such as "refresh progress" or "failed feed markers".

## What "good" means

- From a URL to "seeing the first article" in ≤ 3 interactions and ≤ 5 seconds (excluding network).
- A failed add must say whether it was **a bad address, a network error, or not a feed**, and suggest the next step.
- Adding 10 feeds in a row must not require re-learning the same dialog.
