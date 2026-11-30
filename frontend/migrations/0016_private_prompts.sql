-- Deployment-specific editorial prompts. Contents are uploaded separately and never committed.
CREATE TABLE IF NOT EXISTS private_prompts (
  name TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
