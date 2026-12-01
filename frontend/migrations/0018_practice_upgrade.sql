-- Additive only: existing questions, numbers and attempts are left untouched.
ALTER TABLE practice_items ADD COLUMN code TEXT NOT NULL DEFAULT '';
ALTER TABLE practice_items ADD COLUMN script TEXT NOT NULL DEFAULT '';
ALTER TABLE practice_items ADD COLUMN reference_url TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS practice_imports (
  id TEXT PRIMARY KEY,
  set_id TEXT NOT NULL REFERENCES practice_sets(id),
  created_at TEXT NOT NULL,
  added INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  unchanged INTEGER NOT NULL
);
-- One row per added or updated question. before_json is NULL for additions.
CREATE TABLE IF NOT EXISTS practice_import_changes (
  import_id TEXT NOT NULL REFERENCES practice_imports(id),
  position INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('added','updated')),
  before_json TEXT,
  after_json TEXT NOT NULL,
  PRIMARY KEY (import_id, position)
);

CREATE TABLE IF NOT EXISTS practice_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
