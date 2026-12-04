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
| Launch | The shell paints before the first query lands: the sidebar and the list open with skeleton rows, and the empty-state copy waits until a query has actually answered with nothing | For a few hundred ms every start would otherwise claim "no feeds yet" — the one wrong message that also looks like a teachable first step |
| Add feed | Modal dialog: input → discover → candidates → confirm → result | One state machine, one primary action per state |
| Groups | Created from the group picker inside the add/edit feed dialog; the sidebar "Feeds" header shows the count only | A group exists to hold subscriptions, so it is born where a subscription is placed; the sidebar keeps one less button |
| Narrow window (<1080px) | The reader collapses; clicking an article opens it full-width with a back button | Desktop and mobile share one breakpoint model; the list keeps the "selected" state |
| Tags | The fourth sidebar row opens a tag checklist; several tags are a union (any of them), and each row carries the rename pencil | Tags cut across groups, so the filter has to compose; chips could show one tag at a time and could not express a set |
| List header | Feed avatar + name left; refresh (single feed only), unread-only, mark all read right | Mark all read is scoped to the current feed/group/tag/view and never spills into the rest of the library |
| Icon hints | Every icon-only button in the three top bars (and the drawer's close) raises the same bubble the reader shows for a link address — 250ms, below the button, `bg-popover`; the native `title` is gone from them | WKWebView's native tooltip ignores the theme and arrives late; one bubble shared with the link tip reads as a single affordance, and it carries state the label alone cannot ("Refresh feed") |
| Feed row menu | Right-click (or Shift+F10) a sidebar feed for visit site / group & tags / remove feed; "visit" opens `siteUrl` in the system browser and falls back to the feed's own address when the site is unknown | The feed is the entry to its site, so that door belongs on the row; the app never renders a website itself |
| Article row menu | Right-click (or Shift+F10) a row for star/unstar, open in browser, mark read/unread; the menu never opens the article, and "open in browser" is disabled when the feed carried no link | The three one-click actions that used to require opening the reader first; taking over the menu also replaces the WebKit `Reload` menu that WKWebView showed on an unhandled right click |
| Opening an article | The previous body is wiped, but the placeholder only fills a load that outlasts 150ms; a body that paints before then simply appears. The toolbar never waits: star, read, preview and open-original all render from the list row's own state and stay clickable | `article_get` is SQLite and lands in a frame or two, so an immediate skeleton would be a two-flash placeholder, not feedback; a greyed toolbar reads as "broken", and the row already knows every value the header shows |
| Opening an article | The detail comes from SQLite: the row's excerpt (or the summary) is on screen in one frame. When the feed shipped no body, that excerpt carries a quiet "Fetching the full text…" line while Rust fetches and extracts the page; the document replaces it when the text lands, and a page that yields nothing flips the line to the "this feed only provides a summary" copy. The two rows below the opened one are warmed in the background, so `j` and the next click usually find the body already on disk. A page that failed is retried after 10 minutes, then an hour, then a day — not on every open; `x.com`/`twitter.com` pages are never fetched at all, because their HTML is a login wall | The old flow put the network call in front of the article, so a feed that ships only a teaser meant a skeleton over real text for as long as the page took. The excerpt is already in the database and the document can wait; a retry on every open spent that timeout again for a page that had already refused, and the login wall only replaced the post's own words with X's sign-up form |
| Selecting a source | In three panes, picking a feed, group, tag or view loads its rows and opens the first one, which counts as reading it. Below 1080px nothing opens | The reader column is the point of three panes, so an empty pane after every click wastes a third of the window on the row the user was about to click anyway. On a narrow window the same click would hide the list that was just asked for |
| Article summary | With the setting on (the default), the reader shows an extractive summary above the body: up to four sentences copied verbatim from the article, in reading order, in a quiet block under the title line. It is computed on the device by TextRank — no model, no network — cached per article and regenerated when the body, the title or the algorithm version changes; the article row menu can force it. An article short enough that the summary would repeat the whole body gets no block at all. Turning the setting off stops both the block and the computation | Readers decide whether to read by the first screen; four real sentences say more than a machine paraphrase and cannot invent a fact. The block is the article's own words, so it needs no attribution and no trust in a model |
| Article rows | Three-line title; when the title fills all three lines the summary is replaced by the author | Long titles stay scannable without a taller row |
| Reopening an article | The last 20 details stay cached, so reopening is synchronous: no skeleton, no `article_get`; the body lands where the reader stopped last time | Re-reading never flashes the reader; read/star patches the header and list without rebuilding the body |
| Reading position | A closed article reopens at the same place, and so does one reached again with `j`/`k` or after a restart: the offset is stored as the fraction of the body's scroll range, written about once a second while scrolling and once more on the way out. A first visit always starts at the top, and a body that grew (an excerpt the site filled in) keeps its proportional place instead of a pixel someone measured in another layout | A long read interrupted by another article used to start over from the top, which made "resume" a promise the app did not keep; a ratio survives a re-wrapped or re-themed body, a window resize and a shorter rendering, where a stored pixel offset would land in the wrong section |
| Reading progress | 2px bar under the toolbar on every width; desktop adds a right-edge rail with a ring, percentage and one bar per heading, a to-top glyph under the bars that returns to the first line; hovering the section bars expands a section list, and the glyph never does | "How much is left" and "jump to a section" without leaving the reader; the list never sits on the text |
| Image preview | Clicking a body image opens a black overlay: wheel or trackpad zooms around the cursor between 100% and 500%, drag pans inside the picture's own box with a flick of inertia, pinch works on touch, double-click toggles fit/250%, `+`/`-`/`0` do the same from the keyboard, the percentage chip resets, Escape or a backdrop click closes | A 160px diagram in a narrow column is unreadable, and the mouse is already on the image; nothing to learn, nothing to configure |
| Linked pictures | A picture that the feed wrapped in a link of its own loses that anchor while the reader builds the document: no hover URL, no external-link marker beside a logo. Text links keep both | A body image already opens the zoom overlay on click, so its link could never be followed; the marker was pure noise |
| Mermaid diagrams | A `mermaid` fence is drawn by the app, never by the page: flowchart, state, sequence, class, ER and xy charts become a picture inside the code shell, whose bar still reads MERMAID and whose button copies the fence source; any other family or a broken fence stays a code block. The picture opens in the same overlay as an article image | The body runs no scripts, so rendering can only happen in the host; a graph is readable at its own size, and the overlay already solves that for every other picture |
| A body only grows | An article can arrive from two feeds — the site's own and an aggregator that carries an excerpt — and the entry key then blocks a second store. The rule is "longer wins": a teaser never replaces a full body, a page the reader extracted is never replaced by feed text, and the newest ten stored entries whose body came from a feed are re-read each refresh, so a post the site fixes into a full article is upgraded in place | Same article, two sources: last-writer-wins used to turn the site's full text into a teaser permanently, and a post that grew after publication could never pick up its own body |
| Summary-only articles | The excerpt renders as a centered 34rem column with the "no full body" note and the two open actions; no iframe, no rail | A summary feed should read as a deliberate excerpt, not a title over an empty page |
| Switching subscription or view | The list keeps the previous rows until the new page lands; the skeleton appears only after 150ms. The reader never shows an "Opening…" copy | The query is local and resolves in a frame, so any placeholder is a two-frame flash |
| Refresh | Refreshing every feed is the scheduler's job alone: the auto-refresh interval in settings fires it, and there is no button or shortcut for it (⌘R was removed with the sidebar glyph). A single feed is refreshed from its list header, and only that one runs. A full run goes three at a time and skips a feed that is still inside its error backoff (up to 6 h); that feed's own refresh button always retries. A feed that answers `304 Not Modified` while holding no articles locally is fetched again without its validators, because **Clear now** and the cap keep them. While a run is in flight its button stays at full contrast and turns slowly, instead of going half-faded, and a feed with nothing on screen shows skeleton rows rather than "this feed is empty" | A scheduled pass is the quiet baseline; a manual full fetch was a button that mostly duplicated it, and the shortcut advertised a global action the user could not see running. Five dead hosts must not add 100 s to every refresh, while clicking one feed is the user asking to try now. Three lanes keep the batch polite to hosts we do not own and leave the single SQLite connection idle. A dimmed 16px glyph reads as "unavailable", not "working", and an empty state that appears while the fetch is still running reads as a broken feed |
| Storage | The data section reads the library's live size against a cap (100 MB / **200 MB** default / 500 MB / 1 GB / 2 GB / no limit). Over the cap, an article the reader has opened goes before one they never did, least recently opened first, and the never-opened backlog follows in publication order (first-seen when a feed gave no date) — the place you have already been is the cheapest to give up, and an article nobody opened is the last to go; the file is compacted once the freed pages are worth a rewrite (an eighth of the file, at least 64 MB — so the file may sit above the cap by that much, and is rewritten that much less often); starred articles are never deleted, so a library of stars may stay above the cap. Every deletion is remembered by (feed, entry key) for 30 days, so the next refresh does not store the same articles again only to delete them again. A **Clear now** button in the same section skips the cap: one confirmation that names the article count, then every unstarred article goes (feeds, groups and tags stay), and a refresh afterwards does not quietly refill the library | A reader that never evicts grows until the disk complains, and a silent 40 GB library is a defect. Starred is the one signal the user gave on purpose, so it outranks the cap; deleting anything else first keeps the maximum number of *useful* articles |
| Backup and restore | The data section writes a snapshot of the whole library into `<app data>/backups` (`feedora-<UTC stamp>.db`, `VACUUM INTO`) and lists every `.db` file there newest-first, each identified by when it was written plus its feed and article counts and size (never by a 28-character file name). Restore asks first — file name, what is inside it, and how large the library it replaces is — then copies the current library to `feedora-pre-restore-<stamp>.db` and copies the backup's pages into the open connection. A file that is not a Feedora library, is damaged, or was written by a newer schema stays in the list with a one-line reason and no restore action, the command path refuses it with the live library untouched, and only a file in that folder can be restored at all. Hand-made snapshots are capped at the five newest (older ones are deleted after a new backup), each restorable row carries a delete action with its own confirmation, and the automatic `feedora-pre-restore-*` copy is never pruned behind the reader's back | A backup nobody can open is a placebo, while restoring is the one click that can undo a year of reading — hence the snapshot first, the fixed folder and the confirmation. Swapping pages instead of replacing the file keeps the app running on the same connection, and a backup from an older build is migrated forward by the same migrator the next launch would run |
| Translation entry | The toolbar's translate icon opens a panel anchored under it — not a modal, so the article stays readable behind it — with three answers: the article language (detected from the body's opening, English when the sample is too short or unrecognised), the language to translate into (defaults to the interface language, remembered once changed), and a **replace the original** switch — off means the original sits above the translation, on means only the translation is shown. Nothing is sent yet: confirming records the pair and closes | The body language is a guess, so it stays editable; the target and the switch are the reader's, not this article's, and re-picking them for every article would be the thing that makes translation tiring. No provider is wired, so the entry must not pretend a request was made |
| Menu bar | On desktop the app keeps a status item: the coloured Feedora app tile (cream page, ink arcs, clay dot — not a template image, so the accent survives on a dark menu bar) with the library-wide unread count as its title on macOS. Clicking it drops a short menu — the current count, Open Feedora, Refresh All, Mark All as Read with the window's confirmation, Quit; right click always opens it, and setting the left click to "open the window" keeps the menu on right click. While the icon is on, closing the window hides it (the dock icon reopens it) instead of ending the app; turning the icon off restores the old close-quits behaviour. The count is read from SQLite by Rust after every write and debounced, never passed in from the UI | A menu-bar reader is a badge you glance at, not a window kept in front. The number has to be the database's own, or it lies after an agent write, a purge or a failed refresh; and a count that arrives with a 150 ms delay is cheaper than one `count(*)` per stored article during a refresh |
| Menu bar settings | The appearance section gains four desktop-only controls, persisted with the rest of the preferences: show the icon (on), show the count (on), show `0` when nothing is unread (off), and what a left click does (menu, or the window). Every change is applied to the live status item, not only at the next launch | The icon is the feature's switch; the zero state is opt-in noise, and a reader who clicks to get to the window should not have to learn a second gesture |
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
- Reads need no other setting. **Writes are off by default**: every non-GET request that carries the
  token is answered `403` until the reader turns on "Let an agent change the library" in the data section, and every
  accepted write leaves one line in the log file (the audit trail this app has instead of a second
  database). The same section of the settings dialog is the only place the switch exists.
- With writes on, the agent can add or remove feeds, edit groups/tags, mark read/star, refresh, and
  import/export OPML. Backup and restore, settings (including the storage cap), scheduling and the
  web preview stay UI-only.
- `skills/feedora-assistant/` carries the instructions and the endpoint reference agents use; the
  app itself makes no model calls (the summary is the on-device TextRank one), and the translation
  dialog records a language pair without calling any provider yet.

## What "good" means

- From a URL to "seeing the first article" in ≤3 interactions and ≤5 seconds (excluding network).
- A failed add says whether it was the address, the network, or not a feed, and suggests the next step.
- Adding 10 feeds in a row never requires re-learning the dialog.
