-- Sanitised article HTML is only ever displayed, so it is stored gzipped: measured
-- on real pages a body shrinks about 4x, and decoding costs tens of microseconds —
-- invisible next to parsing the body into a document.
--
-- The table is rebuilt instead of renaming `html` to `body`: the column changes
-- type as well (text -> blob) and SQLite keeps a renamed column's old affinity.
-- `encoding` is a column of its own rather than a magic prefix on the bytes, so a
-- later switch (zstd, or plain text again) is a new value instead of a sniffing
-- rule that has to get every edge case right.
--
-- SQLite cannot gzip, so every row this migration produces is 'plain'; the rows
-- are re-encoded in Rust by `crates/db/src/content.rs` inside the same transaction
-- (`MIGRATIONS` in `migrations.rs` attaches that step to this version), which means
-- an interrupted upgrade leaves neither the version row nor a half-converted table.
CREATE TABLE article_contents_next (
  article_id TEXT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  format     TEXT NOT NULL DEFAULT 'html' CHECK (format IN ('html','text')),
  -- 'plain' is the fail-safe default: a row written without an explicit encoding
  -- still reads back, it just costs more disk.
  encoding   TEXT NOT NULL DEFAULT 'plain' CHECK (encoding IN ('plain','gzip')),
  body       BLOB NOT NULL,        -- sanitised HTML, gzipped; never raw source
  source     TEXT NOT NULL CHECK (source IN ('feed','readability','manual')),
  word_count INTEGER,
  updated_at TEXT NOT NULL
);

INSERT INTO article_contents_next (article_id, format, encoding, body, source, word_count, updated_at)
  SELECT article_id, format, 'plain', CAST(html AS BLOB), source, word_count, updated_at
    FROM article_contents;

DROP TABLE article_contents;
ALTER TABLE article_contents_next RENAME TO article_contents;
