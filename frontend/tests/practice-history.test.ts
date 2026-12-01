import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const migration = (name: string) => readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8');

test('content history keeps the old text of every change and ignores stars and order', () => {
  const db = new DatabaseSync(':memory:');
  for (const name of ['0013_practice', '0018_practice_upgrade', '0019_practice_question_type']) db.exec(migration(name));
  db.exec("INSERT INTO practice_sets VALUES ('s','Sample','2026-01-01'); INSERT INTO practice_groups (id,set_id,name,name_key) VALUES ('g','s','Group','Group')");
  db.exec("INSERT INTO practice_items (id,group_id,prompt,prompt_key,outline) VALUES ('a','g','First','First','old hint')");
  db.exec(migration('0020_practice_content_history'));
  const rows = () => db.prepare('SELECT entity,entity_id,kind,before_json,after_json FROM practice_content_history ORDER BY sequence').all();
  assert.deepEqual(rows().map(row => [row.entity, row.kind]), [['group', 'baseline'], ['item', 'baseline']]);

  db.exec("UPDATE practice_items SET starred=1, sort_order=3, revision=revision+1 WHERE id='a'");
  db.exec("UPDATE practice_groups SET sort_order=2 WHERE id='g'");
  assert.equal(rows().length, 2);

  db.exec("UPDATE practice_items SET outline='new hint' WHERE id='a'");
  db.exec("UPDATE practice_groups SET name='Renamed' WHERE id='g'");
  db.exec("INSERT INTO practice_items (id,group_id,prompt,prompt_key) VALUES ('b','g','Second','Second')");
  const added = rows().slice(2);
  assert.deepEqual(added.map(row => [row.entity_id, row.kind]), [['a', 'updated'], ['g', 'updated'], ['b', 'added']]);
  assert.equal(JSON.parse(String(added[0].before_json)).outline, 'old hint');
  assert.equal(JSON.parse(String(added[0].after_json)).outline, 'new hint');
});
