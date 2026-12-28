-- Drops the CHECK on kind, so a new kind needs no migration: features/moments/domain.ts holds the list and every write is checked against it.
-- To retire a kind, first move its notes to another one, then remove it there. SQLite cannot change a CHECK in place, so the table is
-- rebuilt; every existing row is copied unchanged.
CREATE TABLE moments_new (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  kind TEXT NOT NULL,
  happened_on TEXT NOT NULL,
  context TEXT NOT NULL DEFAULT '',
  hard TEXT NOT NULL DEFAULT '',
  did TEXT NOT NULL DEFAULT '',
  later TEXT NOT NULL DEFAULT '',
  care TEXT NOT NULL DEFAULT '',
  look_back TEXT NOT NULL DEFAULT '' CHECK (look_back IN ('', 'same', 'different', 'unsure')),
  source TEXT NOT NULL DEFAULT 'me' CHECK (source IN ('me', 'ai')),
  revision INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO moments_new (id, text, kind, happened_on, context, hard, did, later, care, look_back, source, revision, created_at, updated_at)
  SELECT id, text, kind, happened_on, context, hard, did, later, care, look_back, source, revision, created_at, updated_at FROM moments;
DROP TABLE moments;
ALTER TABLE moments_new RENAME TO moments;
CREATE INDEX moments_happened ON moments(happened_on, created_at);
