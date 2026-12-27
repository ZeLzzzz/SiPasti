-- Successful web search and page-read results, shared by all sessions.
-- cache_key is a hash, so no query text is stored.
CREATE TABLE IF NOT EXISTS search_cache (
  cache_key TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_search_cache_expires_at
  ON search_cache (expires_at);

-- Our own count of provider usage per calendar month (UTC).
CREATE TABLE IF NOT EXISTS search_usage (
  month TEXT PRIMARY KEY,
  searches INTEGER NOT NULL DEFAULT 0,
  pages INTEGER NOT NULL DEFAULT 0,
  cache_hits INTEGER NOT NULL DEFAULT 0
);
