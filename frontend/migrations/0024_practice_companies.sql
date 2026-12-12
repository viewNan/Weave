-- Company practice lists. Additive only; rows are archived, never deleted.
-- A company owns one list of questions. A row uses the shared answer unless the company has an active variant
-- (its own outline and script) for that question; the prompt always comes from the question itself.
CREATE TABLE IF NOT EXISTS practice_companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  note TEXT NOT NULL DEFAULT '',
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS practice_company_items (
  company_id TEXT NOT NULL REFERENCES practice_companies(id),
  item_id TEXT NOT NULL REFERENCES practice_items(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
  created_at TEXT NOT NULL,
  PRIMARY KEY (company_id, item_id)
);
CREATE INDEX IF NOT EXISTS practice_company_items_item ON practice_company_items(item_id);

CREATE TABLE IF NOT EXISTS practice_variants (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES practice_companies(id),
  item_id TEXT NOT NULL REFERENCES practice_items(id),
  outline TEXT NOT NULL DEFAULT '',
  script TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (company_id, item_id)
);

-- A company's own category in the company bank, for questions only that company asks.
ALTER TABLE practice_groups ADD COLUMN company_id TEXT REFERENCES practice_companies(id);
-- An interview becomes a date on a company's schedule; the old company text and code list stay as they were.
ALTER TABLE practice_interviews ADD COLUMN company_id TEXT REFERENCES practice_companies(id);
-- NULL: the attempt practised the shared answer. Every attempt before this migration did, so none is changed.
ALTER TABLE practice_attempts ADD COLUMN variant_id TEXT REFERENCES practice_variants(id);
CREATE INDEX IF NOT EXISTS practice_attempts_variant ON practice_attempts(variant_id, deleted, sequence);

-- Variant content history, kept apart so the existing history table and its triggers stay untouched.
CREATE TABLE IF NOT EXISTS practice_variant_history (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  variant_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('added','updated')),
  changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  before_json TEXT,
  after_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS practice_variant_history_variant ON practice_variant_history(variant_id, sequence);

CREATE TRIGGER IF NOT EXISTS practice_variants_history_insert AFTER INSERT ON practice_variants BEGIN
  INSERT INTO practice_variant_history (variant_id, kind, after_json) VALUES (NEW.id, 'added',
    json_object('company_id', NEW.company_id, 'item_id', NEW.item_id, 'outline', NEW.outline, 'script', NEW.script, 'archived', NEW.archived));
END;

CREATE TRIGGER IF NOT EXISTS practice_variants_history_update AFTER UPDATE ON practice_variants
WHEN OLD.outline IS NOT NEW.outline OR OLD.script IS NOT NEW.script OR OLD.archived IS NOT NEW.archived
BEGIN
  INSERT INTO practice_variant_history (variant_id, kind, before_json, after_json) VALUES (NEW.id, 'updated',
    json_object('company_id', OLD.company_id, 'item_id', OLD.item_id, 'outline', OLD.outline, 'script', OLD.script, 'archived', OLD.archived),
    json_object('company_id', NEW.company_id, 'item_id', NEW.item_id, 'outline', NEW.outline, 'script', NEW.script, 'archived', NEW.archived));
END;
