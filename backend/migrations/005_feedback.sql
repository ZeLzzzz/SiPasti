-- Thumbs and comments from the app. `id` is made by the app: the same id again replaces the row.
-- `session_id` is only a note, not a foreign key: feedback outlives the chat, which expires after 7 days.
CREATE TABLE IF NOT EXISTS feedback (
  id UUID PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('answer', 'general')),
  -- 'none' is a thumb that was taken back; NULL is general feedback, which has no thumb.
  rating TEXT CHECK (rating IN ('up', 'down', 'none')),
  comment TEXT,
  session_id TEXT,
  question TEXT,
  answer TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((kind = 'answer') = (rating IS NOT NULL)),
  CHECK (kind = 'answer' OR comment IS NOT NULL)
);
