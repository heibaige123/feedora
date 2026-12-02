# PRODUCT.md — Feedora

> Product facts, not visual decisions. See `DESIGN.md` for the visual world and `src/styles.css` for its
> values.

## One line

Collect what you want to read into a quiet local reader: no nudges, no recommendations, no uploads.

## Users and scenarios

- **Primary user**: myself. Opened on a commute or before bed, scanning unread titles, picking 3–5 for a
  careful read — 2–4 sessions a day, 5–30 minutes each.
- **Environment**: desktop (macOS split screen, window often only 1024–1280px wide) and mobile (one hand,
  standing). Will find an RSS address, but will not configure more than two layers.

## Jobs to be done

1. Add a feed and confirm it actually fetches something — the biggest break, always the first priority.
2. Glance at what is new and decide what is worth reading.
3. Read one article quietly, with no interruption, popup, or navigation away.
4. Mark read/starred so reading resumes next time.
5. Keep data on my machine, with a way to export it.

## Non-goals

Social, comments, recommendation algorithms, cloud sync, podcast/video playback, server-side fetch
proxies, AI inside the app.

## Hard constraints

- **Local-first**: no account, no telemetry; cached content stays readable offline.
- **One UI on both ends**: desktop and mobile share the React code and the Rust core (Tauri 2).
- **Fetching and parsing in Rust**: no network requests from the WebView (CORS and security).
- **Article bodies are untrusted**: sanitized, then rendered in an `iframe sandbox` that runs no scripts.
- **Keyboard first (desktop)**: common actions need no mouse.

## Confirmed interaction decisions

| Decision | Conclusion | Why |
| --- | --- | --- |
| First run | Three-pane skeleton visible immediately, list empty, "+" at the top of the sidebar | No onboarding wizard; the empty-state copy has to teach the first step |
| Add feed | Modal dialog: input → discover → candidates → confirm → result | One state machine, one primary action per state |
| Narrow window (<1080px) | The reader collapses; clicking an article opens it full-width with a back button | Desktop and mobile share one breakpoint model; the list keeps the "selected" state |
| List header | Feed avatar + name left; refresh (single feed only), unread-only, mark all read right | Mark all read is scoped to the current feed/group/tag/view and never spills into the rest of the library |
| Opening an article | The body area switches to a skeleton immediately; the previous body never stays while `article_get` runs | Clicks feel instant; stale out-of-order responses are ignored |
| Article rows | Three-line title; when the title fills all three lines the summary is replaced by the author | Long titles stay scannable without a taller row |
| Reopening an article | The last 20 details stay cached, so reopening is synchronous: no skeleton, no `article_get` | Re-reading never flashes the reader; read/star patches the header and list without rebuilding the body |
| Reading progress | 2px bar under the toolbar on every width; desktop adds a right-edge rail with a ring, percentage and one bar per heading; hovering it expands a section list | "How much is left" and "jump to a section" without leaving the reader; the list never sits on the text |
| Image preview | Clicking a body image opens a black overlay: wheel zooms around the cursor between 100% and 500%, drag pans inside the fit box, double-click toggles fit/250%, `+`/`-`/`0` do the same from the keyboard, the percentage chip resets, Escape or a backdrop click closes | A 160px diagram in a narrow column is unreadable, and the mouse is already on the image; nothing to learn, nothing to configure |
| Summary-only articles | The excerpt renders as a centered 34rem column with the "no full body" note and the two open actions; no iframe, no rail | A summary feed should read as a deliberate excerpt, not a title over an empty page |
| Switching subscription or view | The list keeps the previous rows until the new page lands; the skeleton appears only after 150ms. The reader never shows an "Opening…" copy | The query is local and resolves in a frame, so any placeholder is a two-frame flash |
| Refresh | One feed at a time. "Refresh all" skips a feed that is still inside its error backoff (up to 6 h); that feed's own refresh button always retries | Five dead hosts must not add 100 s to every refresh, while clicking one feed is the user asking to try now |

## What "good" means

- From a URL to "seeing the first article" in ≤3 interactions and ≤5 seconds (excluding network).
- A failed add says whether it was the address, the network, or not a feed, and suggests the next step.
- Adding 10 feeds in a row never requires re-learning the dialog.
