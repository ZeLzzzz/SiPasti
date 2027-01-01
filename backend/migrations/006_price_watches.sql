-- One table for price watches from proposal through completion.
-- 'proposed' and 'rejected' are never returned to the app; only the approve endpoint activates a watch.
-- `session_id` is only a note, not a foreign key: a watch outlives its chat.
CREATE TABLE IF NOT EXISTS price_watches (
  id UUID PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('proposed', 'rejected', 'active', 'reached', 'unavailable', 'ended')),
  device_id UUID,
  session_id TEXT,
  product JSONB NOT NULL,
  start_price_idr BIGINT NOT NULL CHECK (start_price_idr > 0),
  target_price_idr INTEGER NOT NULL CHECK (target_price_idr BETWEEN 1 AND 2000000000),
  last_price_idr BIGINT,
  check_every_hours INTEGER NOT NULL DEFAULT 6 CHECK (check_every_hours > 0),
  days INTEGER NOT NULL DEFAULT 14 CHECK (days IN (7, 14, 30)),
  consecutive_failures INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  approved_at TIMESTAMPTZ,
  last_checked_at TIMESTAMPTZ,
  next_check_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  reached_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  claim_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_price_watches_device_id
  ON price_watches (device_id)
  WHERE device_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_price_watches_session_id
  ON price_watches (session_id)
  WHERE session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_price_watches_due
  ON price_watches (next_check_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_price_watches_cleanup
  ON price_watches (status, expires_at, finished_at);
