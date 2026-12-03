# TODO.md — the build queue

The queue, not the contract. Product facts live in `docs/PRODUCT.md`, layout and layer rules in
`docs/ARCHITECTURE.md`, the visual system in `docs/DESIGN.md`, and the phase summary in `AGENTS.md` §12.
This file only answers "what is next, why, and how do I know it is done".

## How to use this file

- **One item = one closeable loop.** An item ships as one commit (or a small stack) whose subject names its
  id, e.g. `feat(reader): restore the reading position (T02)`.
- **Every item carries a verifiable end.** "Do" is the plan; "Done when" is what you check before ticking.
  An item without a checkable end is not ready and belongs in the decision list, not the queue.
- **Dependencies are real.** T07 and T08 gate every provider-backed feature; do not start T09–T11, T14
  before them. T12 and T13 need no model and may jump the AI queue.
- **Landing an item deletes it here** and updates the doc that owns the behaviour (`AGENTS.md` §9) in the
  same commit. Git history is the "done" log; this file never accumulates strikethroughs.
- **Numbers beat adjectives.** Anything performance-related records its measurement in `docs/PERF.md`
  before and after, not in prose.

Size is a relative estimate, not a promise: **S** ≈ half a day, **M** ≈ one to two days, **L** ≈ three or
more.

## Queue at a glance

| ID | Item | Size | Depends on |
| --- | --- | --- | --- |
| T01 | Backup restore | M | — |
| T02 | Reading position (+ eviction key) | M | — |
| T03 | Refresh progress | M | — |
| T04 | Storage usage honesty | S | — |
| T05 | Docs drift | S | — |
| T07 | AI provider layer + secrets | L | — |
| T08 | AI profiles + per-scenario bindings | M | T07 |
| T09 | Real translation | M | T07, T08 |
| T10 | AI summary | M | T07, T08 |
| T11 | Article chat + local/web retrieval | L | T07, T08 |
| T12 | Highlights and notes | M | — |
| T13 | Custom accent colour | S | — |
| T14 | Scheduled digest → email / Notion | L | T07, T08, T10 |
| T15 | Error trail | M | — |
| T16 | Performance budget | M | — |
| T17 | Coverage thresholds enforced | M | — |

---

## P1 — close the promises the UI already makes

### T01 · Backup restore · M

**Why** — `backup_create` writes a snapshot (`src-tauri/src/commands/transfer.rs:32` →
`crates/db/src/lib.rs:100`) and nothing can read it back: no command, no UI row. A backup that cannot be
restored is a placebo, and PRODUCT job 5 is "keep data on my machine, with a way to export it".

**Do**

- `backup_restore`: verify `formatVersion`/`schemaVersion`, run `PRAGMA integrity_check`, snapshot the live
  library first, then swap and reopen the connection (or ask for a restart).
- A corrupt or newer-format file leaves the current library untouched and surfaces as `AppError`.
- One settings row beside `settings.data.backup` (`src/modules/settings/components/panels.tsx:175`), with a
  single confirmation that names the file and the current library size.

**Done when** — a backup restores into a scratch library and the app lists it; a corrupt and a
newer-schema file are both rejected with the live library intact; DB test + frontend busy/error path.

### T02 · Reading position (+ the eviction key) · M

**Why** — reopening a long article starts at the top. The library stores read/starred but no scroll
offset, so "resume next time" is only half true. The same missing column is why eviction
(`repo::storage::oldest_unstarred`, `crates/db/src/repo/storage.rs:27`) deletes by publication date — after
two-phase bodies, the articles holding the most bytes are exactly the ones the user already read.

**Do**

- New migration (`001_init.sql` is frozen): `last_opened_at` + a scroll ratio; write on open and on
  throttled scroll; restore after the body iframe fires load.
- Eviction key becomes "least recently opened"; `PRODUCT.md`'s storage row and the eviction test follow.

**Done when** — the position survives `j`/`k`, closing the reader and an app restart; a restored position
does not count as a fresh open for eviction; an article that predates the column still opens at the top.

## P2 — product gaps

### T03 · Refresh progress · M

**Why** — a batch run is silent except for the current feed's spinning glyph; ten feeds can take a minute
and the user cannot tell "working" from "stuck".

**Do**

- Emit progress from `refresh_all` (`crates/core/src/refresh/mod.rs:216`) as `app://progress` with a small
  payload (feed id, done/total).
- Per-feed state plus a `3/10` counter in the list header; no events emitted while the window is hidden in
  the tray.

**Done when** — a ten-feed run shows the live counter and per-row state; a hidden window produces no
events; a cancelled/aborted run leaves no row stuck "refreshing".

## P3 — trust and docs

### T04 · Storage usage honesty · S

**Why** — `storage_usage` (`crates/core/src/storage.rs:41`) reports SQLite live pages only; the icon cache
under the data dir (`crates/core/src/icons.rs`) is invisible, so the panel understates the library and the
cap is enforced against a number the user cannot see.

**Do** — count the icon directory in `usage()` (or move icon bytes into SQLite); make the panel copy match
T02's new eviction rule.

**Done when** — the panel's number matches the data directory within a few percent on a library with known
icons; the cap test covers the directory, not just pages.

### T05 · Docs drift · S

**Why** — `AGENTS.md` §12 still lists OPML import/export and scheduled refresh as remaining work;
`useTransfer` and `useAutoRefresh` shipped. PRODUCT also omits that translation records only and that a
backup cannot be restored. The next session reads these first, so a stale line costs real work.

**Do** — rewrite §12 to point at this file; add the two missing PRODUCT rows (translation, backup) with
their current limits.

**Done when** — §12 contains no shipped work, and PRODUCT explains both placeholder behaviours without the
reader opening the code. Do this one first if a session starts cold.

## P5 — the AI direction (a product decision gates the whole section)

`docs/PRODUCT.md` currently lists "AI inside the app" under **Non-goals**. Every item below assumes that
line is replaced by a scoped policy: AI runs only on an explicit action or an opt-in schedule, every call
shows what leaves the device and to which provider, keys never enter the WebView, the agent API or a
backup, and each feature keeps a usable offline path. Until PRODUCT says that, treat this section as a
proposal with no queue position.

### T07 · AI provider layer + secrets · L

**Why** — nothing can call a model, and there is no safe place for a key. This is the groundwork for every
provider-backed feature.

**Do**

- New `crates/ai`: request/stream/parse only, depends on `shared` only, no SQL, no tauri; `crates/core`
  drives it, reusing the `reqwest` + SSRF-guard stack from `crates/feed`.
- One trait, three adapters to start: OpenAI-compatible, Anthropic, Gemini. Chat, streaming, token
  accounting, timeout, cancel, retry on 429/5xx with backoff.
- Keys in the OS keychain; never in SQLite, `bindings.ts`, the agent API, exports or a backup snapshot.
  Non-secret config lives in SQLite.
- Streams over a Tauri channel; one in-flight request per feature; cancelling is visible.
- First-use disclosure names the provider and the payload; a master switch turns everything off; without a
  key the app behaves exactly as today.

**Done when** — each adapter round-trips against fixtures; cancel aborts an in-flight stream; a scan of IPC
types, logs and a snapshot finds no key material; a keyless install behaves identically to today.

**Risk** — `keyring` is desktop-only. Decide the mobile story (platform keystore) before promising AI on
mobile; note the decision in `docs/ARCHITECTURE.md`.

### T08 · AI profiles + per-scenario bindings (AI-0) · M

**Why** — one global config cannot express "work key for translation, local model for summaries". Users
run more than one provider, and different jobs want different models.

**Do**

- Profile = provider kind, display name, base URL (self-hosted or proxy), model, request params
  (temperature, max tokens, response language), key handle. Same provider twice with different keys is
  normal; a local Ollama/LM Studio endpoint is an OpenAI-compatible profile with an empty key.
- Bindings for `translation`, `summary`, `chat`, `retrieval`, `digest`: one profile + optional model
  override + one fallback. An unbound scenario keeps today's offline behaviour and says so in the UI.
- `ai_profiles` / `ai_bindings` tables (no secrets); keychain key `profile/<id>`; IPC exposes `hasKey`
  only. Deleting a bound profile asks first; a missing key marks only its own scenarios.
- Settings: add / duplicate / delete / test a profile, masked key, "test connection" (one tiny completion),
  and a scenario matrix. Model lists come from the provider when offered, manual entry otherwise.
- Profiles travel in the backup; keys do not, so a restore shows "needs a key" instead of calling empty.

**Done when** — two profiles for the same provider with different keys resolve independently; translation
and summary use different models; an unbound scenario never makes a request; no secret appears in IPC,
logs, the agent API or a snapshot.

### T09 · Real translation (AI-1) · M

**Why** — the dialog records a language pair and closes; PRODUCT already says "Nothing is sent yet". A
control that does nothing is worse than no control.

**Do**

- Replace the record-only flow (`src/modules/reader/components/TranslatePopover.tsx`,
  `useTranslateChoice.ts`); keep the pair and the "replace the original" switch, use the profile bound to
  `translation`.
- Chunk the sanitized body by block under the model window, preserve block structure, stream into the
  chosen mode; the original stays untouched until the translation is complete.
- Cache per (article id, body hash, target language, provider/model, prompt version); body or model change
  invalidates it.
- Interim, if this waits: hide the toolbar entry rather than ship a no-op.

**Done when** — two providers both translate; keyless/offline shows an explicit unavailable state; a
failure or a cancel never half-replaces the body; a cache hit makes no request.

### T10 · AI summary (AI-2) · M

**Why** — `crates/summary`'s TextRank is extractive and offline; an abstractive summary is the feature
people expect from "AI summary", but the offline one must stay as the floor.

**Do**

- Keep TextRank as the default and the fallback; add an opt-in abstractive summary cached with (body hash,
  model, prompt version, locale). Long bodies chunk and map-reduce.
- Label the block with its source and offer regenerate; keep the existing "a summary that repeats the whole
  body renders nothing" rule.
- One request per article; a failure falls back to the extractive block, visibly labelled.

**Done when** — toggling the setting changes the block immediately; invalidation on body/model/title
change; the chunk split and the fallback are tested.

### T11 · Article chat + local and web retrieval (AI-3) · L

**Why** — the largest item, and the one that turns the library into something queryable. Split it into
three shippable steps, in this order.

**Do**

- **T11a · Chat**: stable block ids in `src/modules/reader/lib/readerDocument.ts`; selection-scoped and
  whole-article chat; streamed answers; citations jump to their block.
- **T11b · Local retrieval**: SQLite FTS5 (BM25) over title/summary/body plain text — this is also the
  standalone search the library is missing — scoped to the current feed/group/tag/unread/date. Ships
  without any AI call.
- **T11c · Web retrieval**: behind an explicit per-query toggle with a pluggable provider
  (Brave/Tavily/Exa); results fetched as text through the existing SSRF guard; only the question leaves,
  never the article body.
- Prompt assembly and the tool loop live in `crates/core`; the renderer only sends messages and renders
  events, so no key can reach the WebView. History is local and deleted with the article.

**Done when** — offline says "unavailable" instead of hanging; every citation resolves; with no key the
entry walks the user to settings; T11b returns results with AI switched off entirely.

### T12 · Highlights and notes (AI-4) · M

**Why** — the one reading feature that is missing regardless of AI; it also gives chat something concrete
to act on ("ask about this passage").

**Do**

- Selection inside the sandboxed body posts to the host (the parent already attaches listeners to that
  document).
- Anchor with quote + prefix/suffix + block id + offsets, so a re-sanitized body leaves an orphan mark
  instead of a wrong one. Render with the CSS Custom Highlight API if WKWebView supports it (verify
  first), otherwise inject marks while `readerDocument.ts` builds the document — never mutate after paint.
- A `highlights` table (colour, note, created_at), deleted with the article and carried in the backup. The
  selection popover offers colour, note, copy and "ask about this" (feeds T11).

**Done when** — a mark survives reload and a body re-fetch; an orphan is listed and removable; the note is
reachable without a mouse; the axe suite stays green.

### T13 · Custom accent colour (AI-5) · S

**Why** — preferences already persist and the tokens already exist; a reader who wants their own accent
has no way to set it. Cheap, visible, and independent of everything else.

**Do**

- Six to eight presets plus a custom hex/oklch value; derive the light and dark palettes and their
  foregrounds, clamping lightness so text keeps ≥ 4.5:1 (`a11y.spec.ts` already asserts contrast).
- Apply before first paint through the same boot path as the light/dark switch; record the derivation rule
  in `docs/DESIGN.md`. Preferences live in `src/shared/stores/preferences/parse.ts`; tokens in
  `src/styles.css` (`--primary`, `--accent`, `--ring`).

**Done when** — the derivation is a pure, unit-tested function; no flash on launch; an invalid or legacy
stored colour falls back to the current clay accent.

### T14 · Scheduled digest → email / Notion (AI-6) · L

**Why** — an AI digest is only useful if it arrives without opening the app. This is the most opinionated
item in the file and the one most likely to conflict with local-first, so the delivery decision comes
first.

**Do**

- Per-feed schedule (daily or weekly, local time), one run per window with catch-up suppression; the app
  must be running, which close-to-tray already allows.
- The digest covers the window's unread items, is cached, and is previewed in-app before delivery; failures
  back off and surface on that feed's row. Send links and the digest, never full bodies.
- **Decision — delivery path**: in-app adapters (SMTP, Notion API: credentials, keychain, security review)
  versus handing delivery to the external agent over the loopback API (`skills/feedora-assistant`).
  Recommended: **agent-side** — that transport already exists, is token-guarded and audited, so the app
  only has to generate and expose the digest.
- Every send is audited in the log table; a revoked token pauses delivery with a visible error.

**Done when** — a 7-day digest over 3 feeds arrives once per window; nothing is sent while the feature is
off; a failed send does not mark articles read.

## P6 — observability, quality and speed

### T15 · An error trail we can actually follow · M

**Why** — the only durable trace is the rotating INFO file from `src-tauri/src/logging.rs` (five days, and
a release build has no console). Feed failures land in `feed_fetch_logs`, 29 `warn!`/`error!` sites cover
the rest, and nothing joins a message on screen to a line in the file. Renderer errors never leave the
WebView, and most call sites log `error.message`, which drops the `source` chain.

**Do**

- One id per IPC call: a command wrapper logs `command, duration, code, id` (debug on success, warn on
  failure) and returns the id inside `AppError`; the UI prints it in the error copy so a screenshot maps to
  one line. No command swallows an `Err` without passing through it.
- Front end: `window.onerror`, `unhandledrejection` and a React error boundary forward to a rate-limited
  `log_frontend` command (message, stack, route, version; never article text, URLs or tokens). Today a
  renderer crash is a blank pane with no trace anywhere.
- Panic hook writing through `tracing` before the process dies (code, message, thread; not the backtrace).
- Give feed failures a face: `feed_fetch_logs` already stores status, code, duration and attempt — show the
  last failure in the feed row menu and add "copy diagnostics" (version, schema, db size, last 20 errors).
- Redact before shipping the log: no bearer tokens, API keys, `Authorization`, `~/.feedora/token`, or query
  strings that may carry a secret. `crates/feed/src/http.rs` logs full URLs today — decide and test the
  userinfo/query rule. Bodies and agent tokens never enter the log.
- Level switch (info/debug) applied live, a size cap in addition to daily rotation, "open log folder" on
  desktop and the share sheet on mobile. Logs stay outside the library DB so a backup never carries them.

**Done when** — a deliberately failing command produces one UI-visible id and one matching log line; a
thrown renderer error reaches the file; a redaction test fails if a key or token is logged; `pnpm check`
green.

### T16 · A performance budget before any optimisation · M

**Why** — there is no repeatable measurement, so "faster" cannot be judged and every refactor is a guess.
Measure first, then fix only what misses.

**Do**

- One script (`scripts/perf.ts`, or a cargo test binary behind `--ignored`) seeds a 10k-article library and
  prints: cold start → first list paint, feed switch → list paint, cached vs cold article open, the three
  `articles::counts` scans, `articles_list` at offset 0 / 1k / 10k, tray sync after a write, release RSS.
  Commit the numbers to `docs/PERF.md`; a change that regresses one carries a note.
- Agree budgets, then hold them: cold start to list < 500 ms, feed switch < 100 ms, cached article open
  < 80 ms, no long task over 50 ms while scrolling 100 rows. Use `performance.mark`/`measure` in the
  renderer, wall clock in the script; the regression guard is one loose e2e assertion, never a tight race.
- Suspects, in order: (1) readability extraction + `ammonia` sanitising run on a Tokio worker — only the
  tray calls `spawn_blocking` today, so a batch refresh can stall other async work; (2) the body string
  crossing IPC on every open — measure bytes, consider a channel or an on-disk body for very large
  articles; (3) `articles::counts` (three scalar scans) plus `core.counts()` after every write; (4) TextRank
  on the first open of a long article; (5) 100-row list re-render on each unread toggle and image lazy
  loading; (6) mermaid on the main thread; (7) offset pagination only once the keyset item moves up.
- State what is already fine so it is not "optimised" again: the 8 MB feed cap, three-lane refresh, the
  20-entry detail cache, and the paginated list.

**Done when** — numbers exist in `docs/PERF.md`, one verdict line per suspect (fix / leave with a number),
and the two frontend budgets are asserted once.

### T17 · Enforce the coverage thresholds · M

**Why** — AGENTS §8 promises `crates/shared` ≥ 90% and the other core crates ≥ 80% statements / 75% branches,
but `pnpm test:coverage` only prints the table: `cargo llvm-cov` runs without `--fail-under-*`, and a
workspace-wide floor would be dragged down by `src-tauri` (an uncovered UI shell), so one global number
cannot express the rule. A crate dropping from 85% to 60% still leaves CI green today.

**Do** — read `cargo llvm-cov --json --summary-only`, aggregate per workspace crate (skip `src-tauri` and
file-only test helpers), and fail naming the crate, metric and floor; keep `crates/shared` on its own 90%
rule. Print the small table on a passing run too. Keep the aggregation in one tested function with a fixture
JSON, and keep the script itself out of the measured set.

**Done when** — pushing a real crate below its floor turns CI red with that crate in the message; the
floors live in one place that the docs point at; a green run still shows the table.

---

## Deferred, with the reason

| ID | Item | Why it waits |
| --- | --- | --- |
| D1 | Keyset pagination `(COALESCE(published_at, first_seen_at), id)` | offset 10000 is 16.9 ms today; `appendUnique` already hides duplicates |
| D2 | Startup first paint (option C: `visible: false` until first data) | A+B (media query + boot skeleton) cover the visible gap |
| D3 | 1024–1280px icon rail for the list | visual change, after the mobile cluster |
| D4 | Agent API settings toggle | the listener is lazily opened and token-guarded; politeness, not a hole |
| D5 | iOS smoke test | `rustup target add aarch64-apple-ios` then `tauri ios`; the only unexercised platform claim. Android still cannot build locally |

A deferred item that stops being deferred gets a T-id and a section; it does not get promoted by editing
this table.
