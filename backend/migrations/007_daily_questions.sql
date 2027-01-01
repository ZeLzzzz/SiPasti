-- Daily question counts per Jakarta calendar day (YYYY-MM-DD) and HMAC-hashed network.
-- Rows of earlier days are removed by the periodic cleanup in PostgresSessionStore.
CREATE TABLE IF NOT EXISTS daily_questions (
  day TEXT NOT NULL,
  network TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (day, network)
);
