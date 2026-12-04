-- The reader's place in an article, and the key eviction sorts on.
--
-- `reading_states` is where per-reader state already lives (read, starred), so the
-- position joins it instead of adding two more columns to `articles`: a position is
-- something the reader did, not something the feed said.
--
-- `scroll_ratio` is a ratio, not a pixel offset: the same article re-sanitised,
-- re-themed or opened at another window width keeps its place, and a body that grew
-- since (a teaser replaced by the full post) still lands proportionally.
ALTER TABLE reading_states ADD COLUMN last_opened_at TEXT;

ALTER TABLE reading_states ADD COLUMN scroll_ratio REAL NOT NULL DEFAULT 0
  CHECK (scroll_ratio >= 0 AND scroll_ratio <= 1);
