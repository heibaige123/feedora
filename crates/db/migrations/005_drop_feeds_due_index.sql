-- A feed's only clock is the retry time written by a failed fetch, and nothing
-- filters on it: a refresh reads every feed row and sorts out the backoff in Rust.
-- The index was written for a per-feed scheduler that was never built (the scheduler
-- is the interval the reader sets in settings), so it was a write on every refresh
-- and a read by nobody. The column stays; the index goes.
DROP INDEX ix_feeds_due;
