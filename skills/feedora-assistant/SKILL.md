---
name: feedora-assistant
description: Drive a running Feedora desktop library through its local agent API — list feeds, search and read articles, summarize or inspect saved content, manage groups, tags, read/starred state, refresh feeds, import/export OPML. Use when a user asks an agent to inspect their subscriptions, triage unread articles, organise feeds, or export their library from Feedora.
---

# Feedora Assistant

## How Feedora exposes data

Feedora has **no MCP server**. It exposes a loopback-only HTTP API that opens on demand:

```
~/.feedora/token          # 0600, created on first app launch
~/.feedora/wake           # agent writes a timestamp here to ask for a listener
~/.feedora/endpoint.json  # {"port": 4710, "version": "0.1.0"} while listening
```

The listener is **lazy**: the app binds a port only after `wake` changes, and closes it after
15 minutes without a request. The token never changes, so a single read is enough.

Use the bundled script — it does the wake/handshake/retry for you. Every path below is relative to
this skill's folder (the absolute location is in the `magpie-skills` index):

```bash
python3 scripts/feedora_api.py wake
python3 scripts/feedora_api.py get /api/feeds
python3 scripts/feedora_api.py get "/api/articles?view=unread&limit=20"
python3 scripts/feedora_api.py post /api/articles/abc/read --json '{"value":true}'
```

`curl` works too, once you know the port and token:

```bash
TOKEN=$(cat ~/.feedora/token)
PORT=$(python3 -c 'import json,pathlib;print(json.loads(pathlib.Path.home().joinpath(".feedora/endpoint.json").read_text())["port"])')
curl -s -H "Authorization: Bearer $TOKEN" "http://127.0.0.1:$PORT/api/feeds"
```

If both fail, the desktop app is not running (or `FEEDORA_HOME` points elsewhere). Stop and tell
the user instead of trying to reach SQLite directly.

## Ground rules

- **Read first.** Explore with `GET` before changing anything.
- **Ask before destructive or bulk work:** deleting feeds/groups/tags, `mark-all-read`, OPML import,
  or renaming taxonomy the user did not name.
- **Never print the token**, and never paste `token` / `endpoint.json` content into an answer.
- `FEEDORA_API_PORT` is read by the app; if the user set it, use their port instead of 4710.
- Prefer API calls over direct SQLite access. The app owns the database; a second writer can block.
- This API is English-only on purpose: `message` is the same string the UI would show.

## Common tasks

### Inspect the library

`GET /api/feeds` returns each subscription with `unread`, `tags`, `lastStatus`, `lastErrorMessage`,
`consecutiveFailures`, `nextFetchAt` — enough for a health report (stale feeds, failing feeds).
`GET /api/counts` gives unread/starred/total plus per-feed unread.

### Find and read articles

`GET /api/articles` accepts `view=all|unread|starred`, `feedId`, `categoryId`, `tagIds=a,b`,
`ungrouped=true`, `limit` (1–200), `offset`. `counts` is present only on the first page.
Article rows carry `title`, `feedTitle`, `publishedAt`, `summary`, `isRead`, `isStarred`.

`GET /api/articles/{id}` returns the stored body (`contentHtml`) or extracts and caches it from the
article URL first — slower but never empty for a live site. Report titles, feeds and dates; quote
sparingly and link with `url` when present.

### Triage

- `POST /api/articles/{id}/read` `{"value": true}` and `POST /api/articles/{id}/star` `{"value": true}`.
- `POST /api/articles/mark-all-read` `{"feedId": "…", "categoryId": null, "tagIds": []}` — the
  three fields are required; pass exactly one scope, or all `null`/empty for **the whole library**.
  Confirm destructive scope with the user before calling.

### Organise feeds

- Groups: `GET/POST /api/groups`, `PATCH|DELETE /api/groups/{id}`, `POST /api/groups/reorder {"ids":[…]}`.
- Assign a feed: `POST /api/feeds/{id}/group {"groupId": "…"}` (`{"groupId": null}` removes it).
- Tags are created by name: `POST /api/feeds/{id}/tags {"names": ["rust","web"]}` replaces the set.
  Rename/delete through `PATCH|DELETE /api/tags/{id}`.

### Add or refresh

- `POST /api/feeds/discover {"url": "https://example.com"}` lists candidates without subscribing.
- `POST /api/feeds {"url": "…"}` subscribes (201 new, 200 already existed) and fetches once.
- `POST /api/feeds/{id}/refresh` and `POST /api/feeds/refresh` report `status`,
  `newArticles`, `durationMs`, `errorMessage`. Refreshing many feeds is slow: say how many and
  confirm before a full-library refresh.

### Substantiate a claim (no AI endpoints)

Feedora has no server-side summariser or translator. Take `contentHtml` from
`GET /api/articles/{id}`, strip tags, and summarise locally in the model — never claim the app
generated the summary.

### Export / import

`GET /api/opml` returns the OPML document (`text/xml`); `POST /api/opml` takes the raw XML body.
Deleting and re-importing subscriptions loses read state, so confirm before an import.

## Reference

`references/api.md` lists every endpoint, request shape and error code.
