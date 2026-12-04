# Feedora agent API

Base URL: `http://127.0.0.1:<port>/api`, where `<port>` comes from `~/.feedora/endpoint.json`
(default 4710; an occupied port falls back to an OS-assigned one).

## Handshake

| File | Written by | Meaning |
| --- | --- | --- |
| `~/.feedora/token` | Feedora, once | 64 hex chars, mode 0600. Send as `Authorization: Bearer <token>` |
| `~/.feedora/wake` | agent | Any non-empty content; a new value asks for a listener |
| `~/.feedora/endpoint.json` | Feedora | `{"port": 4710, "version": "1.0.0"}` — exists only while listening |

The listener closes after 15 minutes without a request, so an agent run starts with:

1. write a fresh value to `wake`;
2. poll `endpoint.json` (≤ 8 s);
3. `GET /api/version` to confirm; repeat step 1 if it fails.

Override the directory with `FEEDORA_HOME` (useful for tests and alternate profiles).

## Guards

Every request must satisfy all three, otherwise the app answers `401`/`403` with the usual error
body:

| Check | Rejection |
| --- | --- |
| `Host` names loopback (`127.x`, `::1`, `localhost`) | `403` |
| No `Origin` header and `Sec-Fetch-Site` is not `cross-site` | `403` |
| `Authorization: Bearer <token>` matches `token` | `401` |

Non-GET requests have a fourth gate: **writes are off by default** and answered
`403 invalid_input` with "Agent writes are turned off …" until the person at the keyboard turns on
"Let an agent change the library" in Feedora's settings (Data section). `GET /api` reports the current
value as `writesEnabled`, so a refused write is not a mystery. Every accepted write is logged once with
its method and path.

There is no CORS support, no OPTIONS handling, and no unauthenticated endpoint.

## Errors

```json
{ "code": "invalid_input", "message": "invalid feed id format" }
```

| Status | `code` | When |
| --- | --- | --- |
| 400 | `invalid_input` | bad id/name/URL, unknown field, malformed JSON, bad query value |
| 401 | `invalid_input` | missing/wrong bearer token |
| 403 | `invalid_input` | non-loopback Host, browser Origin, or a write while the switch is off |
| 404 | `not_found` | unknown route or missing feed/article/group/tag |
| 409 | `conflict` | duplicate group/tag name |
| 422 | `parse` | the remote document could not be parsed |
| 502 | `network` | DNS/TLS/HTTP failure while fetching |
| 500 | `database` / `io` / `internal` | local failure; retry is unlikely to help |

`message` is the English string the desktop UI would show. Bodies use `camelCase`.

## Endpoints

### App

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api` | — | `{name, docs, endpoints[]}` |
| GET | `/api/version` | — | `{name, version, schemaVersion}` |
| GET | `/api/counts` | — | `{unread, starred, total, perFeed[{feedId, unread}]}` |

### Feeds

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/feeds` | — | `FeedSummary[]` |
| POST | `/api/feeds/discover` | `{url}` | `{normalizedUrl, candidates[{title,url,kind}]}` |
| POST | `/api/feeds` | `{url}` | `{feed, alreadyExisted, newArticles, warning}` — 201 new, 200 existing |
| DELETE | `/api/feeds/{id}` | — | 204 |
| POST | `/api/feeds/{id}/refresh` | — | `RefreshResult` |
| POST | `/api/feeds/refresh` | — | `RefreshResult[]` |
| GET | `/api/feeds/{id}/icon` | — | `{dataUrl}` (may be `null`) |
| POST | `/api/feeds/{id}/group` | `{groupId}` (nullable) | 204 |
| POST | `/api/feeds/{id}/tags` | `{names: string[]}` | `TagRef[]` (replaces the set) |
| POST | `/api/feeds/reorder` | `{ids: string[]}` | 204 |

`FeedSummary` = feed row (`id, url, urlNormalized, siteUrl, title, description, iconUrl, feedType,
categoryId, fetchIntervalMinutes, etag, lastModified, lastFetchedAt, lastSuccessAt, lastStatus,
lastErrorMessage, consecutiveFailures, nextFetchAt`) plus `unread` and `tags[{id,name}]`.

`RefreshResult` = `{feedId, status: ok|not_modified|error, newArticles, totalEntries, durationMs,
errorMessage}`.

### Groups

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/groups` | — | `CategorySummary[]` = `{id, name, unread, feedCount}` |
| POST | `/api/groups` | `{name}` | `CategorySummary` — 201 |
| PATCH | `/api/groups/{id}` | `{name}` | 204 |
| DELETE | `/api/groups/{id}` | — | 204 (feeds stay, become ungrouped) |
| POST | `/api/groups/reorder` | `{ids}` | 204 |

### Tags

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/tags` | — | `TagSummary[]` = `{id, name, unread, feedCount}` |
| PATCH | `/api/tags/{id}` | `{name}` | 204 |
| DELETE | `/api/tags/{id}` | — | 204 |

Tags are created implicitly by `POST /api/feeds/{id}/tags`.

### Articles

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/articles?view=&feedId=&categoryId=&tagIds=&ungrouped=&limit=&offset=` | — | `{items: ArticleRow[], counts: null \| Counts}` |
| GET | `/api/articles/{id}` | — | `ArticleDetail` |
| POST | `/api/articles/{id}/read` | `{value: bool}` | 204 |
| POST | `/api/articles/{id}/star` | `{value: bool}` | 204 |
| POST | `/api/articles/mark-all-read` | `{feedId: string\|null, categoryId: string\|null, tagIds: string[]}` | `{changed}` |

Query rules:

- `view` is `all` (default), `unread`, `starred`.
- `tagIds` is comma-separated; the view is the union of the named tags.
- `limit` defaults to 100 and clamps to 1–200; `offset` defaults to 0.
- `counts` is `null` when `offset > 0` — only the first page pays for the whole-library scan.
- Unknown query keys and unknown body fields are rejected with `400`.

`ArticleRow` = `{id, url, title, author, summary, imageUrl, siteName, publishedAt, firstSeenAt,
isRead, isStarred, feedId, feedTitle}`. `ArticleDetail` adds `contentHtml`, `contentSource`
(`feed` \| `readability`), `wordCount`.

`mark-all-read` requires all three fields: pass `feedId`, `categoryId` or `tagIds` for one scope, or
`{"feedId": null, "categoryId": null, "tagIds": []}` to mark the **entire library**. Always pass the
scope the user actually selected, and confirm before a bulk write.

### OPML

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/opml` | — | OPML document, `text/xml; charset=utf-8` |
| POST | `/api/opml` | raw XML (`text/xml`) | `{imported, skipped, groupsCreated}` |

The body is the document itself, not JSON. The importer caps at 10 MiB.

## Not exposed

Database backup/restore, settings, auto-refresh scheduling, and the in-app article preview are
desktop-only actions. Ask the user to use the app for those.
