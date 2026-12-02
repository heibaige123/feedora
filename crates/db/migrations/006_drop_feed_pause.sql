DROP INDEX IF EXISTS ix_feeds_due;
ALTER TABLE feeds DROP COLUMN is_paused;
CREATE INDEX ix_feeds_due ON feeds (next_fetch_at);
