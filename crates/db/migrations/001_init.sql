-- The whole schema, as one baseline.
--
-- Feedora has no released builds yet, so there is no older database to upgrade:
-- the pre-release migration chain (001–009) was squashed here on 2026-12-03.
-- From this point on a schema change is a new numbered file; this one is frozen
-- and its checksum is verified at startup.

CREATE TABLE categories (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_categories_name ON categories (name COLLATE NOCASE);
CREATE INDEX ix_categories_order ON categories (sort_order, name);

CREATE TABLE feeds (
  id                     TEXT PRIMARY KEY,
  url                    TEXT NOT NULL,              -- what the reader pasted
  url_normalized         TEXT NOT NULL,              -- dedupe key
  site_url               TEXT,                       -- the feed's home page
  title                  TEXT NOT NULL,
  description            TEXT,
  icon_url               TEXT,
  feed_type              TEXT NOT NULL DEFAULT 'unknown'
                         CHECK (feed_type IN ('rss','atom','jsonfeed','unknown')),
  category_id            TEXT REFERENCES categories(id) ON DELETE SET NULL,
  sort_order             INTEGER NOT NULL DEFAULT 0,
  fetch_interval_minutes INTEGER NOT NULL DEFAULT 60 CHECK (fetch_interval_minutes >= 5),
  etag                   TEXT,
  last_modified          TEXT,
  last_fetched_at        TEXT,
  last_success_at        TEXT,
  last_status            TEXT CHECK (last_status IN ('ok','not_modified','error')),
  last_error_code        TEXT,
  last_error_message     TEXT,
  consecutive_failures   INTEGER NOT NULL DEFAULT 0,
  next_fetch_at          TEXT,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_feeds_url ON feeds (url_normalized);
CREATE INDEX ix_feeds_category_order ON feeds (category_id, sort_order);

CREATE TABLE articles (
  id                 TEXT PRIMARY KEY,
  url                TEXT,                            -- the link as the feed wrote it
  canonical_url_hash TEXT,                            -- sha256(normalized url), cross-feed dedupe key
  title              TEXT NOT NULL,
  author             TEXT,
  summary            TEXT,                            -- plain text, tags removed
  image_url          TEXT,
  site_name          TEXT,
  published_at       TEXT,                            -- declared by the source, may be NULL
  first_seen_at      TEXT NOT NULL,                   -- when this app first stored the row
  updated_at         TEXT NOT NULL,
  CHECK (url IS NOT NULL OR title <> '')
);
CREATE UNIQUE INDEX ux_articles_canonical
  ON articles (canonical_url_hash)
  WHERE canonical_url_hash IS NOT NULL;
CREATE INDEX ix_articles_published ON articles (published_at DESC, id DESC);
CREATE INDEX ix_articles_seen ON articles (first_seen_at DESC, id DESC);
CREATE INDEX ix_articles_effective_time
  ON articles (COALESCE(published_at, first_seen_at) DESC, id DESC);

CREATE TABLE feed_entries (
  id           TEXT PRIMARY KEY,
  feed_id      TEXT NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,
  article_id   TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  entry_key    TEXT NOT NULL,      -- dedupe key inside one feed
  fetched_at   TEXT NOT NULL,      -- when this entry was seen in a fetch
  created_at   TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_feed_entries_key ON feed_entries (feed_id, entry_key);
CREATE INDEX ix_feed_entries_article ON feed_entries (article_id);
CREATE INDEX ix_feed_entries_feed ON feed_entries (feed_id, fetched_at DESC);
CREATE INDEX ix_feed_entries_feed_article ON feed_entries (feed_id, article_id);

CREATE TABLE reading_states (
  article_id  TEXT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  is_read     INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0,1)),
  read_at     TEXT,
  is_starred  INTEGER NOT NULL DEFAULT 0 CHECK (is_starred IN (0,1)),
  starred_at  TEXT,
  updated_at  TEXT NOT NULL
);
CREATE INDEX ix_reading_states_unread ON reading_states (is_read, article_id);
CREATE INDEX ix_reading_states_starred ON reading_states (is_starred, article_id);

CREATE TABLE article_contents (
  article_id TEXT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  format     TEXT NOT NULL DEFAULT 'html' CHECK (format IN ('html','text')),
  html       TEXT NOT NULL,        -- after the ammonia allowlist, never raw source
  source     TEXT NOT NULL CHECK (source IN ('feed','readability','manual')),
  word_count INTEGER,
  updated_at TEXT NOT NULL
);

CREATE TABLE feed_fetch_logs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  feed_id       TEXT NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,
  started_at    TEXT NOT NULL,
  finished_at   TEXT,
  status        TEXT NOT NULL CHECK (status IN ('ok','not_modified','error')),
  http_status   INTEGER,
  duration_ms   INTEGER,
  items_found   INTEGER NOT NULL DEFAULT 0,
  items_new     INTEGER NOT NULL DEFAULT 0,
  bytes         INTEGER,
  error_code    TEXT,
  error_message TEXT
);
CREATE INDEX ix_fetch_logs_feed ON feed_fetch_logs (feed_id, started_at DESC);

CREATE TABLE feed_tags (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_feed_tags_name ON feed_tags (name COLLATE NOCASE);

CREATE TABLE feed_tag_links (
  feed_id    TEXT NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,
  tag_id     TEXT NOT NULL REFERENCES feed_tags(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (feed_id, tag_id)
);
CREATE INDEX ix_feed_tag_links_tag ON feed_tag_links (tag_id);

CREATE TABLE app_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Extractive summaries are derived data, so they live next to the article instead
-- of inside it: the row is keyed by article and invalidated by the content hash,
-- the title hash and the algorithm version, which means a re-fetch, a renamed
-- article or an algorithm bump regenerates instead of serving stale text.
CREATE TABLE article_summaries (
  article_id             TEXT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  content_hash           TEXT NOT NULL,
  title_hash             TEXT NOT NULL,
  algorithm              TEXT NOT NULL,
  language               TEXT NOT NULL,
  text                   TEXT NOT NULL,
  sentences              TEXT NOT NULL,
  sentence_count         INTEGER NOT NULL,
  summary_sentence_count INTEGER NOT NULL,
  processing_time_ms     INTEGER NOT NULL,
  created_at             TEXT NOT NULL
);

-- A body that had to be fetched from the article page is a network round trip, and
-- some pages will never pay off (a timeout, a login wall, a script-only shell).
-- Remembering the last attempt is what keeps the reader from paying that cost on
-- every single open: the core owns the backoff and only stores the due time here.
--
-- The row is keyed by article and cascades with it, so the table holds nothing for
-- an article that was pruned and no body was ever kept for.
CREATE TABLE article_body_attempts (
  article_id      TEXT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  attempts        INTEGER NOT NULL,
  last_attempt_at TEXT NOT NULL,
  next_attempt_at TEXT NOT NULL,
  last_error      TEXT
);

CREATE INDEX ix_feeds_due ON feeds (next_fetch_at);
