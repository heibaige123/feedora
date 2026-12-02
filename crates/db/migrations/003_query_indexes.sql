CREATE INDEX ix_articles_effective_time
  ON articles (COALESCE(published_at, first_seen_at) DESC, id DESC);
