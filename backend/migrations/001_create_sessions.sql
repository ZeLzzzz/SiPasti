CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS analysis_sessions (
  session_id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('needs_clarification', 'complete')),
  product_url TEXT,
  raw_text TEXT,
  locked_product JSONB NOT NULL,
  product_specs JSONB NOT NULL DEFAULT '{}'::jsonb,
  research_notes JSONB NOT NULL DEFAULT '{}'::jsonb,
  verdict JSONB,
  alternatives JSONB NOT NULL DEFAULT '[]'::jsonb,
  profile JSONB NOT NULL DEFAULT '{}'::jsonb,
  clarification_question TEXT,
  missing_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days')
);

CREATE INDEX IF NOT EXISTS idx_analysis_sessions_expires_at
  ON analysis_sessions (expires_at);

CREATE TABLE IF NOT EXISTS session_messages (
  id BIGSERIAL PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES analysis_sessions(session_id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_session_messages_session_id_id
  ON session_messages (session_id, id);
