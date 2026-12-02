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
| Groups | Created from the group picker inside the add/edit feed dialog; the sidebar "Feeds" header shows the count only | A group exists to hold subscriptions, so it is born where a subscription is placed; the sidebar keeps one less button |
| Narrow window (<1080px) | The reader collapses; clicking an article opens it full-width with a back button | Desktop and mobile share one breakpoint model; the list keeps the "selected" state |
| Tags | The fourth sidebar row opens a tag checklist; several tags are a union (any of them), and each row carries the rename pencil | Tags cut across groups, so the filter has to compose; chips could show one tag at a time and could not express a set |
| List header | Feed avatar + name left; refresh (single feed only), unread-only, mark all read right | Mark all read is scoped to the current feed/group/tag/view and never spills into the rest of the library |
| Icon hints | Every icon-only button in the three top bars (and the drawer's close) raises the same bubble the reader shows for a link address — 250ms, below the button, `bg-popover`; the native `title` is gone from them | WKWebView's native tooltip ignores the theme and arrives late; one bubble shared with the link tip reads as a single affordance, and it carries state the label alone cannot ("Refresh feed") |
| Feed row menu | Right-click (or Shift+F10) a sidebar feed for visit site / group & tags / remove feed; "visit" opens `siteUrl` in the system browser and falls back to the feed's own address when the site is unknown | The feed is the entry to its site, so that door belongs on the row; the app never renders a website itself |
| Article row menu | Right-click (or Shift+F10) a row for star/unstar, open in browser, mark read/unread; the menu never opens the article, and "open in browser" is disabled when the feed carried no link | The three one-click actions that used to require opening the reader first; taking over the menu also replaces the WebKit `Reload` menu that WKWebView showed on an unhandled right click |
| Opening an article | The previous body is wiped, but the placeholder only fills a load that outlasts 150ms; a body that paints before then simply appears. The toolbar never waits: star, read, preview and open-original all render from the list row's own state and stay clickable | `article_get` is SQLite and lands in a frame or two, so an immediate skeleton would be a two-flash placeholder, not feedback; a greyed toolbar reads as "broken", and the row already knows every value the header shows |
| Article rows | Three-line title; when the title fills all three lines the summary is replaced by the author | Long titles stay scannable without a taller row |
| Reopening an article | The last 20 details stay cached, so reopening is synchronous: no skeleton, no `article_get` | Re-reading never flashes the reader; read/star patches the header and list without rebuilding the body |
| Reading progress | 2px bar under the toolbar on every width; desktop adds a right-edge rail with a ring, percentage and one bar per heading, a to-top glyph under the bars that returns to the first line; hovering the section bars expands a section list, and the glyph never does | "How much is left" and "jump to a section" without leaving the reader; the list never sits on the text |
| Image preview | Clicking a body image opens a black overlay: wheel or trackpad zooms around the cursor between 100% and 500%, drag pans inside the picture's own box with a flick of inertia, pinch works on touch, double-click toggles fit/250%, `+`/`-`/`0` do the same from the keyboard, the percentage chip resets, Escape or a backdrop click closes | A 160px diagram in a narrow column is unreadable, and the mouse is already on the image; nothing to learn, nothing to configure |
| Linked pictures | A picture that the feed wrapped in a link of its own loses that anchor while the reader builds the document: no hover URL, no external-link marker beside a logo. Text links keep both | A body image already opens the zoom overlay on click, so its link could never be followed; the marker was pure noise |
| Mermaid diagrams | A `mermaid` fence is drawn by the app, never by the page: flowchart, state, sequence, class, ER and xy charts become a picture inside the code shell, whose bar still reads MERMAID and whose button copies the fence source; any other family or a broken fence stays a code block. The picture opens in the same overlay as an article image | The body runs no scripts, so rendering can only happen in the host; a graph is readable at its own size, and the overlay already solves that for every other picture |
| Summary-only articles | The excerpt renders as a centered 34rem column with the "no full body" note and the two open actions; no iframe, no rail | A summary feed should read as a deliberate excerpt, not a title over an empty page |
| Switching subscription or view | The list keeps the previous rows until the new page lands; the skeleton appears only after 150ms. The reader never shows an "Opening…" copy | The query is local and resolves in a frame, so any placeholder is a two-frame flash |
| Refresh | Refreshing every feed is the scheduler's job alone: the auto-refresh interval in settings fires it, and there is no button or shortcut for it (⌘R was removed with the sidebar glyph). A single feed is refreshed from its list header, and only that one runs. A full run goes three at a time and skips a feed that is still inside its error backoff (up to 6 h); that feed's own refresh button always retries. A feed that answers `304 Not Modified` while holding no articles locally is fetched again without its validators, because **Clear now** and the cap keep them. While a run is in flight its button stays at full contrast and turns slowly, instead of going half-faded, and a feed with nothing on screen shows skeleton rows rather than "this feed is empty" | A scheduled pass is the quiet baseline; a manual full fetch was a button that mostly duplicated it, and the shortcut advertised a global action the user could not see running. Five dead hosts must not add 100 s to every refresh, while clicking one feed is the user asking to try now. Three lanes keep the batch polite to hosts we do not own and leave the single SQLite connection idle. A dimmed 16px glyph reads as "unavailable", not "working", and an empty state that appears while the fetch is still running reads as a broken feed |
| Storage | The data section reads the library's live size against a cap (100 MB / **200 MB** default / 500 MB / 1 GB / 2 GB / no limit). Over the cap, the least recent unstarred articles are deleted—oldest publication first, first-seen when a feed gave no date—and the file is compacted; starred articles are never deleted, so a library of stars may stay above the cap. A **Clear now** button in the same section skips the cap: one confirmation that names the article count, then every unstarred article goes (feeds, groups and tags stay) | A reader that never evicts grows until the disk complains, and a silent 40 GB library is a defect. Starred is the one signal the user gave on purpose, so it outranks the cap; deleting anything else first keeps the maximum number of *useful* articles |
| Licenses | Settings has a sixth section listing the app's own MIT license and every direct dependency (name, license, homepage link). The list lives in `src/modules/settings/model/licenses.ts` and carries no versions, so upgrades never make it stale | Attribution belongs on the device, offline, in the same place as the version number; a generated transitive tree (569 crates) would bury the ten components a user can actually name |

## Agent access

Feedora is driven by a person, but a local agent may read and edit the same library through the
app it is already running. There is no MCP server and no second process:

- The app exposes a **loopback-only HTTP API** (`crates/api`) with the same services the UI uses.
- The listener is **lazily opened**: an agent writes `~/.feedora/wake`; the app binds `127.0.0.1:4710`
  (or a free port) and publishes `~/.feedora/endpoint.json`. Fifteen minutes without a request closes
  it again, so an untouched app has no open port.
- Every call needs `Authorization: Bearer <token>` read from `~/.feedora/token` (created once, 0600).
  Browser-originated requests and non-loopback `Host` headers are refused.
- The agent can read feeds/groups/tags/articles, mark read/star, refresh, and import/export OPML.
  Backup, settings (including the storage cap), scheduling and the web preview stay UI-only.
- `skills/feedora-assistant/` carries the instructions and the endpoint reference agents use; the
  app itself ships no AI, no summariser and no translation.

## What "good" means

- From a URL to "seeing the first article" in ≤3 interactions and ≤5 seconds (excluding network).
- A failed add says whether it was the address, the network, or not a feed, and suggests the next step.
- Adding 10 feeds in a row never requires re-learning the dialog.
