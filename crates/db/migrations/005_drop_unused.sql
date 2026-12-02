DROP INDEX IF EXISTS ix_feed_entries_article;
DROP INDEX IF EXISTS ix_feed_entries_feed;

ALTER TABLE feed_entries DROP COLUMN title;
ALTER TABLE feed_entries DROP COLUMN summary;
ALTER TABLE feed_entries DROP COLUMN author;
ALTER TABLE feed_entries DROP COLUMN guid;
ALTER TABLE feed_entries DROP COLUMN url;
ALTER TABLE feed_entries DROP COLUMN published_at;

CREATE INDEX ix_feed_entries_article ON feed_entries (article_id);
CREATE INDEX ix_feed_entries_feed ON feed_entries (feed_id, fetched_at DESC);

ALTER TABLE reading_states DROP COLUMN is_archived;

DROP TABLE IF EXISTS filter_rules;
DROP TABLE IF EXISTS app_settings;
