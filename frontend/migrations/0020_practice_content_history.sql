-- Archive of every content change, whichever path writes it. Stars, order and practice records are not content.
-- Additive only. There is no screen for this yet; it is read with SQL when something has to be looked up or restored.
CREATE TABLE IF NOT EXISTS practice_content_history (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  entity TEXT NOT NULL CHECK (entity IN ('item','group')),
  entity_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('baseline','added','updated')),
  changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  before_json TEXT,
  after_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS practice_content_history_entity ON practice_content_history(entity, entity_id, sequence);

-- The content as it stood when archiving started.
INSERT INTO practice_content_history (entity, entity_id, kind, after_json)
SELECT 'group', id, 'baseline', json_object('set_id', set_id, 'name', name, 'archived', archived) FROM practice_groups;
INSERT INTO practice_content_history (entity, entity_id, kind, after_json)
SELECT 'item', id, 'baseline', json_object('group_id', group_id, 'prompt', prompt, 'outline', outline, 'question_type', question_type, 'code', code, 'script', script, 'reference_url', reference_url, 'archived', archived) FROM practice_items;

CREATE TRIGGER IF NOT EXISTS practice_items_history_insert AFTER INSERT ON practice_items BEGIN
  INSERT INTO practice_content_history (entity, entity_id, kind, after_json) VALUES ('item', NEW.id, 'added',
    json_object('group_id', NEW.group_id, 'prompt', NEW.prompt, 'outline', NEW.outline, 'question_type', NEW.question_type, 'code', NEW.code, 'script', NEW.script, 'reference_url', NEW.reference_url, 'archived', NEW.archived));
END;

CREATE TRIGGER IF NOT EXISTS practice_items_history_update AFTER UPDATE ON practice_items
WHEN OLD.group_id IS NOT NEW.group_id OR OLD.prompt IS NOT NEW.prompt OR OLD.outline IS NOT NEW.outline OR OLD.question_type IS NOT NEW.question_type
  OR OLD.code IS NOT NEW.code OR OLD.script IS NOT NEW.script OR OLD.reference_url IS NOT NEW.reference_url OR OLD.archived IS NOT NEW.archived
BEGIN
  INSERT INTO practice_content_history (entity, entity_id, kind, before_json, after_json) VALUES ('item', NEW.id, 'updated',
    json_object('group_id', OLD.group_id, 'prompt', OLD.prompt, 'outline', OLD.outline, 'question_type', OLD.question_type, 'code', OLD.code, 'script', OLD.script, 'reference_url', OLD.reference_url, 'archived', OLD.archived),
    json_object('group_id', NEW.group_id, 'prompt', NEW.prompt, 'outline', NEW.outline, 'question_type', NEW.question_type, 'code', NEW.code, 'script', NEW.script, 'reference_url', NEW.reference_url, 'archived', NEW.archived));
END;

CREATE TRIGGER IF NOT EXISTS practice_groups_history_insert AFTER INSERT ON practice_groups BEGIN
  INSERT INTO practice_content_history (entity, entity_id, kind, after_json) VALUES ('group', NEW.id, 'added',
    json_object('set_id', NEW.set_id, 'name', NEW.name, 'archived', NEW.archived));
END;

CREATE TRIGGER IF NOT EXISTS practice_groups_history_update AFTER UPDATE ON practice_groups
WHEN OLD.name IS NOT NEW.name OR OLD.archived IS NOT NEW.archived
BEGIN
  INSERT INTO practice_content_history (entity, entity_id, kind, before_json, after_json) VALUES ('group', NEW.id, 'updated',
    json_object('set_id', OLD.set_id, 'name', OLD.name, 'archived', OLD.archived),
    json_object('set_id', NEW.set_id, 'name', NEW.name, 'archived', NEW.archived));
END;
