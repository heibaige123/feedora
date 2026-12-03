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
