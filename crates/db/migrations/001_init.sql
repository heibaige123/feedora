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
  url                    TEXT NOT NULL,
  url_normalized         TEXT NOT NULL,
  site_url               TEXT,
  title                  TEXT NOT NULL,
  description            TEXT,
  icon_url               TEXT,
  feed_type              TEXT NOT NULL DEFAULT 'unknown'
                         CHECK (feed_type IN ('rss','atom','jsonfeed','unknown')),
  category_id            TEXT REFERENCES categories(id) ON DELETE SET NULL,
  sort_order             INTEGER NOT NULL DEFAULT 0,
  is_paused              INTEGER NOT NULL DEFAULT 0 CHECK (is_paused IN (0,1)),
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
CREATE INDEX ix_feeds_due ON feeds (is_paused, next_fetch_at);

CREATE TABLE articles (
  id                 TEXT PRIMARY KEY,
  url                TEXT,
  canonical_url_hash TEXT,
  title              TEXT NOT NULL,
  author             TEXT,
  summary            TEXT,
  image_url          TEXT,
  site_name          TEXT,
  published_at       TEXT,
  first_seen_at      TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  CHECK (url IS NOT NULL OR title <> '')
);
CREATE UNIQUE INDEX ux_articles_canonical
  ON articles (canonical_url_hash)
  WHERE canonical_url_hash IS NOT NULL;
CREATE INDEX ix_articles_published ON articles (published_at DESC, id DESC);
CREATE INDEX ix_articles_seen ON articles (first_seen_at DESC, id DESC);

CREATE TABLE feed_entries (
  id           TEXT PRIMARY KEY,
  feed_id      TEXT NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,
  article_id   TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  entry_key    TEXT NOT NULL,
  guid         TEXT,
  url          TEXT,
  title        TEXT NOT NULL,
  summary      TEXT,
  author       TEXT,
  published_at TEXT,
  fetched_at   TEXT NOT NULL,
  created_at   TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_feed_entries_key ON feed_entries (feed_id, entry_key);
CREATE INDEX ix_feed_entries_article ON feed_entries (article_id, published_at DESC, fetched_at DESC);
CREATE INDEX ix_feed_entries_feed ON feed_entries (feed_id, published_at DESC, fetched_at DESC);
CREATE INDEX ix_feed_entries_feed_article ON feed_entries (feed_id, article_id);

CREATE TABLE reading_states (
  article_id  TEXT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  is_read     INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0,1)),
  read_at     TEXT,
  is_starred  INTEGER NOT NULL DEFAULT 0 CHECK (is_starred IN (0,1)),
  starred_at  TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0,1)),
  updated_at  TEXT NOT NULL
);
CREATE INDEX ix_reading_states_unread ON reading_states (is_read, article_id);
CREATE INDEX ix_reading_states_starred ON reading_states (is_starred, article_id);

CREATE TABLE article_contents (
  article_id TEXT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  format     TEXT NOT NULL DEFAULT 'html' CHECK (format IN ('html','text')),
  html       TEXT NOT NULL,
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

CREATE TABLE app_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE filter_rules (
  id         TEXT PRIMARY KEY,
  scope      TEXT NOT NULL CHECK (scope IN ('global','feed')),
  feed_id    TEXT REFERENCES feeds(id) ON DELETE CASCADE,
  field      TEXT NOT NULL CHECK (field IN ('title','summary','content','author','url')),
  match_type TEXT NOT NULL
             CHECK (match_type IN ('contains','starts_with','ends_with','equals','glob')),
  pattern    TEXT NOT NULL CHECK (length(pattern) BETWEEN 1 AND 200),
  action     TEXT NOT NULL CHECK (action IN ('hide','mark_read','star')),
  is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((scope = 'feed' AND feed_id IS NOT NULL) OR (scope = 'global' AND feed_id IS NULL))
);
CREATE INDEX ix_filter_rules_scope ON filter_rules (scope, feed_id, sort_order);
