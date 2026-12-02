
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
