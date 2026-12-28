-- SiPasti no longer remembers anything about its user between chats.
ALTER TABLE chat_sessions DROP COLUMN IF EXISTS about_user;
