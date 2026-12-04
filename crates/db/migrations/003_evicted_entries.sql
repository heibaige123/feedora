-- Deleting an article takes its `feed_entries` row with it (ON DELETE CASCADE), so
-- the feed forgets it ever stored that item — and the next refresh offers the same
-- entries again: they are sanitised, extracted and stored, then evicted again by the
-- same rule. At the storage cap that loop never settles.
--
-- This table is the memory the cascade cannot keep: the (feed, entry key) pair of
-- every article an eviction or a manual purge removed, with the day it went.
-- Ingestion skips a key recorded here while it is younger than the retention window
-- (the constant lives in `crates/core`, which owns that decision), and the table
-- prunes its own old rows on every write.
--
-- The rows cascade with their feed: removing a feed is meant to be reversible by
-- adding it again, so it must not inherit a list of items to skip.
CREATE TABLE evicted_entries (
  feed_id    TEXT NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,
  entry_key  TEXT NOT NULL,
  evicted_at TEXT NOT NULL,
  PRIMARY KEY (feed_id, entry_key)
);
CREATE INDEX ix_evicted_entries_at ON evicted_entries (evicted_at);
