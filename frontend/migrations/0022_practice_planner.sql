-- Interviews and dated review plans. Additive only; rows are archived, never deleted.
CREATE TABLE practice_interviews (
  id TEXT PRIMARY KEY,
  company TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE practice_plans (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  title TEXT NOT NULL,
  group_ids TEXT NOT NULL DEFAULT '[]',
  source TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX practice_plans_day ON practice_plans (archived, day);
