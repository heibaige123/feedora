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
