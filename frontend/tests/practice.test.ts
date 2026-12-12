import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { displayCode, displayCodeList, filterItems, scoredFluentCount, storedCodeList, fluentProgress, normalized, PracticeError, practicePriority, practiceQueue, questionCode, reorderQueue, studyDay, nextStudyDayDelay, type PracticeItem, type Rating } from '../features/practice/domain.ts';
import { fieldLimits, itemBody, itemUpdateBody, validateField } from '../features/practice/item-edit.ts';
import { parseImport } from '../features/practice/import-format.ts';
import { exportMarkdown } from '../features/practice/export.ts';
import { PracticeService, type PracticeDatabase, type Statement } from '../features/practice/service.ts';
import { requireSameOrigin } from '../features/recipes/server/auth.ts';

// Execute the service's real SQL and migration with SQLite, including atomic D1-style batches.
class SqlStatement implements Statement {
  db: DatabaseSync; query: string; values: SQLInputValue[];
  constructor(db: DatabaseSync, query: string, values: SQLInputValue[] = []) { this.db = db; this.query = query; this.values = values; }
  bind(...values: unknown[]) { return new SqlStatement(this.db, this.query, values as SQLInputValue[]); }
  first<T>(): Promise<T | null> { return Promise.resolve((this.db.prepare(this.query).get(...this.values) ?? null) as T | null); }
  all<T>(): Promise<{ results: T[] }> { return Promise.resolve({ results: this.db.prepare(this.query).all(...this.values) as T[] }); }
  rawRun() { return { meta: { changes: Number(this.db.prepare(this.query).run(...this.values).changes) } }; }
  run() { return Promise.resolve(this.rawRun()); }
}
class TestDatabase implements PracticeDatabase {
  raw = new DatabaseSync(':memory:');
  constructor(numbers = true, upgrade = numbers) { this.raw.exec('PRAGMA foreign_keys=ON'); this.raw.exec(readFileSync(new URL('../migrations/0021_practice_templates.sql', import.meta.url), 'utf8')); this.raw.exec(readFileSync(new URL('../migrations/0022_practice_planner.sql', import.meta.url), 'utf8')); this.raw.exec(readFileSync(new URL('../migrations/0013_practice.sql', import.meta.url), 'utf8')); if (numbers) this.raw.exec(readFileSync(new URL('../migrations/0014_practice_question_numbers.sql', import.meta.url), 'utf8')); if (upgrade) { this.raw.exec(readFileSync(new URL('../migrations/0018_practice_upgrade.sql', import.meta.url), 'utf8')); this.raw.exec(readFileSync(new URL('../migrations/0019_practice_question_type.sql', import.meta.url), 'utf8')); this.raw.exec(readFileSync(new URL('../migrations/0024_practice_companies.sql', import.meta.url), 'utf8')); } }
  prepare(sql: string) { return new SqlStatement(this.raw, sql); }
  async batch(statements: Statement[]) {
    this.raw.exec('BEGIN');
    try { const result = statements.map(statement => (statement as SqlStatement).rawRun()); this.raw.exec('COMMIT'); return result; }
    catch (error) { this.raw.exec('ROLLBACK'); throw error; }
  }
}
const material = '# 面接\nQ: 自己紹介をしてください。\nA:\n名前と現在の立場\n\n- 経験\n  詳細をそのまま保持。\n\nQ: 質問はありますか？\n\n# 技術\nQ: 研究の説明\n二行目\nA:\n「結果」：😀 Q: # 通常文字';
test('templates persist globally, retry safely, and only rename or soft archive', async t => {
  const { db, service, setId } = await fixture(t);
  const id = crypto.randomUUID(), source = '  A01\r\n\n- Q0002  \n';
  const create = { action: 'template', mode: 'create', id, name: '  Daily  ', source };
  const before = await service.exportSnapshot();
  await service.execute(create); await service.execute(create);
  const first = (await service.dashboard(setId)).templates;
  // Lines that name one question are stored as its Q-number; other lines stay as typed.
  const stored = '  A01\n\nQ0002\n';
  assert.equal(first.length, 1); assert.equal(first[0].source, stored); assert.equal(first[0].name, 'Daily');
  assert.equal(first[0].archived, 0); assert.equal(first[0].created_at, first[0].updated_at);
  const other = await service.saveSet({ name: 'Other' });
  const device = new PracticeService(db, () => new Date('2026-12-02T00:00:00Z'));
  assert.deepEqual((await device.dashboard(String(other.id))).templates, first);
  await device.execute({ action: 'template', mode: 'rename', id, name: 'Renamed', source: 'ignored' });
  await device.execute({ action: 'template', mode: 'archive', id, source: 'ignored', name: 'ignored' });
  const archived = (await service.dashboard()).templates[0];
  assert.equal(archived.name, 'Renamed'); assert.equal(archived.source, stored); assert.equal(archived.archived, 1);
  assert.equal(archived.created_at, first[0].created_at); assert.equal(archived.updated_at, '2026-12-02T00:00:00.000Z');
  await device.execute({ action: 'template', mode: 'restore', id });
  const restored = (await service.dashboard()).templates;
  assert.equal(restored.length, 1); assert.equal(restored[0].archived, 0); assert.equal(restored[0].source, stored);
  const after = await service.exportSnapshot(setId);
  assert.deepEqual(after.items, before.items); assert.deepEqual(after.attempts, before.attempts);
  assert.ok(!('templates' in after));
});

test('template validation rejects empty, oversized, unknown and conflicting writes without changes', async t => {
  const { service } = await fixture(t);
  const create = { action: 'template', mode: 'create', id: crypto.randomUUID(), name: 'Name', source: 'A01' };
  for (const changes of [{ name: '' }, { name: ' ' }, { name: 1 }, { name: 'n'.repeat(101) }, { source: '' }, { source: '\n ' }, { source: null }, { source: 'x'.repeat(10001) }, { id: '' }, { mode: 'delete' }]) {
    await assert.rejects(service.execute({ ...create, ...changes }), PracticeError);
  }
  assert.deepEqual((await service.dashboard()).templates, []);
  await service.execute({ ...create, name: 'n'.repeat(100), source: 'x'.repeat(10000) });
  const before = (await service.dashboard()).templates;
  for (const mode of ['rename', 'archive', 'restore']) {
    await assert.rejects(service.execute({ action: 'template', mode, id: 'missing', name: 'Name' }),
      (error: unknown) => error instanceof PracticeError && error.status === 404);
  }
  for (const name of ['', ' ', 'x'.repeat(101), null]) {
    await assert.rejects(service.execute({ action: 'template', mode: 'rename', id: create.id, name }), PracticeError);
  }
  await assert.rejects(service.execute(create), (error: unknown) => error instanceof PracticeError && error.status === 409);
  assert.deepEqual((await service.dashboard()).templates, before);
});

test('0021 only adds an empty global template table and keeps existing content and history', t => {
  const db = new DatabaseSync(':memory:'); t.after(() => db.close());
  for (const name of ['0013_practice', '0014_practice_question_numbers', '0018_practice_upgrade', '0019_practice_question_type', '0020_practice_content_history']) {
    db.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'));
  }
  db.exec(`INSERT INTO practice_sets VALUES ('s','Existing','2026-01-01');
    INSERT INTO practice_groups (id,set_id,name,name_key) VALUES ('g','s','G','G');
    INSERT INTO practice_items (id,group_id,prompt,prompt_key) VALUES ('i','g','Question','Question');
    INSERT INTO practice_attempts (id,item_id,rating,study_day,created_at) VALUES ('a','i','fluent','2026-12-01','2026-12-01T00:00:00Z');`);
  const tables = db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table'").all();
  const rows = tables.map(table => db.prepare(`SELECT * FROM "${table.name}"`).all());
  db.exec(readFileSync(new URL('../migrations/0021_practice_templates.sql', import.meta.url), 'utf8'));
  for (const [index, table] of tables.entries()) {
    assert.deepEqual(db.prepare(`SELECT * FROM "${table.name}"`).all(), rows[index]);
    assert.equal(db.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(table.name as string)?.sql, table.sql);
  }
  assert.deepEqual(db.prepare('SELECT * FROM practice_templates').all(), []);
});

async function fixture(t: { after: (fn: () => void) => void }) {
  const db = new TestDatabase(); t.after(() => db.raw.close());
  let now = new Date('2026-11-27T12:00:00+09:00');
  const service = new PracticeService(db, () => now);
  const { id: setId } = await service.saveSet({ name: 'Practice' });
  await service.importContent(String(setId), material, false);
  // Always the same question: the first one of the first category.
  const seeded = await service.dashboard(String(setId));
  const firstId = seeded.items.find(item => item.group_id === seeded.groups[0].id)!.id;
  const fresh = async () => (await service.dashboard(String(setId))).items.find(item => item.id === firstId)!;
  const record = async (mode: string, rating?: string, id = crypto.randomUUID()) => {
    const item = await fresh();
    return service.record({ itemId: item.id, revision: item.revision, day: studyDay(now), mode, rating, id });
  };
  return { db, service, setId: String(setId), fresh, record, setNow: (value: string) => { now = new Date(value); }, advance: (hours: number) => { now = new Date(now.getTime() + hours * 3_600_000); } };
}

test('study days use Tokyo 04:00 across midnight, year changes and offsets', () => {
  const cases = [
    ['2026-11-27T03:59:59+09:00', '2026-11-26'], ['2026-11-27T04:00:00+09:00', '2026-11-27'],
    ['2026-11-28T00:30:00+09:00', '2026-11-27'], ['2026-11-27T19:00:00Z', '2026-11-28'],
    ['2027-01-01T03:59:59+09:00', '2026-12-31'], ['2027-01-01T04:00:00+09:00', '2027-01-01'],
    ['2026-11-26T14:00:00-05:00', '2026-11-27'],
  ];
  for (const [input, expected] of cases) assert.equal(studyDay(new Date(input)), expected);
  assert.equal(nextStudyDayDelay(new Date('2026-11-27T03:59:59+09:00')), 1000);
  assert.equal(nextStudyDayDelay(new Date('2026-11-27T04:00:00+09:00')), 86_400_000);
});
test('import preserves whole outlines, paragraphs, indentation, Unicode and multiline questions', () => {
  const result = parseImport(material);
  assert.deepEqual(result.errors, []); assert.equal(result.count, 3); assert.equal(result.groups.length, 2);
  assert.equal(result.groups[0].items[0].outline, '名前と現在の立場\n\n- 経験\n  詳細をそのまま保持。');
  assert.equal(result.groups[0].items[1].outline, '');
  assert.equal(result.groups[1].items[0].prompt, '研究の説明\n二行目');
  assert.equal(result.groups[1].items[0].outline, '「結果」：😀 Q: # 通常文字');
  assert.deepEqual(parseImport(`\uFEFF\n\x60\x60\x60text\r\n${material}\r\n\x60\x60\x60\n`).groups, result.groups.map(group => ({ ...group, line: group.line + 2, items: group.items.map(item => ({ ...item, line: item.line + 2 })) })));
});
test('escaped reserved markers survive inside outlines; malformed markers have line errors', () => {
  const parsed = parseImport('# A\nQ: Test\nA:\n\\# Heading\n\\Q: literal\n\\A:\n\\```');
  assert.deepEqual(parsed.errors, []); assert.equal(parsed.groups[0].items[0].outline, '# Heading\nQ: literal\nA:\n```');
  for (const marker of ['Q：bad', 'q: bad', '## bad', '＃ A', 'A: text']) {
    assert.ok(parseImport(`# A\nQ: Test\n${marker}`).errors.some(error => error.line === 3), marker);
  }
  assert.ok(parseImport('# A\nQ: X\nA:\nA:').errors.length);
  assert.ok(parseImport('# A\nQ: X\nQ: X').errors.length);
  assert.ok(parseImport('# A\n# B').errors.length);
  assert.ok(parseImport('Q: X').errors.length);
  assert.equal(normalized(' e\u0301\n  A '), 'é A');
});
test('re-imports update matched questions, keep history, and bad input changes nothing', async t => {
  const { service, setId, record, fresh } = await fixture(t);
  await record('rate', 'fluent');
  const original = await fresh(), before = await service.history(original.id);
  const retry = await service.importContent(setId, material.replace('名前と現在の立場', 'changed'), false);
  assert.equal(retry.added, 0); assert.equal(retry.updated, 1); assert.equal(retry.unchanged, 2);
  assert.deepEqual(await service.history(original.id), before);
  assert.equal((await fresh()).outline, 'changed\n\n- 経験\n  詳細をそのまま保持。');
  const invalid = await service.importContent(setId, '# New\nQ: valid\n# Invalid', false);
  assert.ok(invalid.errors.length); assert.equal((await service.dashboard(setId)).groups.length, 2);
});
test('archived groups block the entire import until explicitly restored', async t => {
  const { service, setId } = await fixture(t);
  const group = (await service.dashboard(setId)).groups[0];
  await service.saveGroup({ id: group.id, name: group.name, archived: true });
  const result = await service.importContent(setId, `# New\nQ: New\n# ${group.name}\nQ: Another`, false);
  assert.ok(result.errors.length);
  assert.equal((await service.dashboard(setId)).groups.length, 2);
  assert.equal((await service.dashboard(setId)).groups.find(value => value.id === group.id)?.archived, 1);
});
test('D1-style batch constraint failure rolls the import back, including newly created groups', async t => {
  const { db, service, setId } = await fixture(t);
  db.raw.exec("CREATE TRIGGER reject_question BEFORE INSERT ON practice_items WHEN NEW.prompt='reject' BEGIN SELECT RAISE(ABORT, 'test failure'); END;");
  await assert.rejects(service.importContent(setId, '# New\nQ: valid\nQ: reject', false));
  assert.equal((await service.dashboard(setId)).groups.length, 2);
  assert.equal((await service.dashboard(setId)).items.length, 3);
});
test('checking then rating is one attempt; again adds an unrated attempt without losing prior mastery', async t => {
  const { service, fresh, record } = await fixture(t);
  await record('check'); await record('rate', 'fluent');
  let item = await fresh(); assert.equal(item.today_count, 1); assert.equal(item.latest_rating, 'fluent');
  await record('rate', 'shaky'); item = await fresh(); assert.equal(item.today_count, 1);
  const { undo } = await record('again'); assert.ok(undo);
  item = await fresh(); assert.equal(item.today_count, 2); assert.equal(item.latest_rating, null); assert.equal(item.current_rating, 'shaky');
  await record('rate', 'unknown');
  const history = await service.history(item.id); assert.equal(history[0].rating, 'unknown'); assert.equal(history[1].rating, 'shaky');
  assert.equal((await fresh()).today_count, 2);
});
test('undo changes only its target attempt; delete and restore recalculate mastery', async t => {
  const { service, fresh, record } = await fixture(t);
  await record('rate', 'fluent'); await record('again');
  const { undo } = await record('rate', 'unknown'); assert.ok(undo);
  await service.changeAttempt(undo);
  let item = await fresh(); assert.equal(item.current_rating, 'fluent'); assert.equal(item.latest_rating, null);
  const latest = (await service.history(item.id))[0];
  const removed = await service.changeAttempt({ itemId: item.id, attemptId: latest.id, revision: item.revision, deleted: 1 });
  item = await fresh(); assert.equal(item.today_count, 1);
  await service.changeAttempt(removed.undo); assert.equal((await fresh()).today_count, 2);
});
test('creation retry is idempotent, even after subsequent attempts', async t => {
  const { service, record, fresh } = await fixture(t);
  const item = await fresh(), id = crypto.randomUUID();
  const body = { itemId: item.id, revision: item.revision, id, mode: 'rate', rating: 'fluent', day: '2026-11-27' };
  await service.record(body); await record('again'); await service.record(body);
  assert.equal((await fresh()).today_count, 2);
});
test('racing devices cannot both create attempts or overwrite a newer one', async t => {
  const { service, fresh } = await fixture(t);
  const item = await fresh();
  const body = { itemId: item.id, revision: item.revision, day: '2026-11-27', mode: 'rate' };
  const results = await Promise.allSettled([
    service.record({ ...body, id: crypto.randomUUID(), rating: 'fluent' }),
    service.record({ ...body, id: crypto.randomUUID(), rating: 'unknown' }),
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal((await fresh()).today_count, 1);
  const current = await fresh();
  await assert.rejects(service.record({ ...body, id: crypto.randomUUID(), rating: 'shaky' }), (error: unknown) => error instanceof PracticeError && error.status === 409);
  assert.equal((await fresh()).current_rating, current.current_rating);
});
test('04:00 resets today while preserving history, and rejects stale-day edits', async t => {
  const { service, fresh, record, setNow } = await fixture(t);
  setNow('2026-11-28T03:59:59+09:00'); await record('rate', 'shaky');
  const old = await fresh(); setNow('2026-11-28T04:00:00+09:00');
  let item = await fresh(); assert.equal(item.today_count, 0); assert.equal(item.latest_rating, null); assert.equal(item.current_rating, 'shaky');
  await assert.rejects(service.record({ itemId: item.id, revision: item.revision, mode: 'rate', rating: 'fluent', id: crypto.randomUUID(), day: '2026-11-27' }));
  await record('rate', 'fluent'); item = await fresh();
  const attempts = await service.history(item.id); assert.equal(attempts.length, 2);
  assert.equal(attempts[1].rating, old.current_rating); assert.equal(attempts[0].study_day, '2026-11-28');
});
test('notes, item edits, starring and archives preserve attempts; stale edits fail', async t => {
  const { service, fresh, record } = await fixture(t);
  await record('check'); const original = await fresh();
  const attempt = (await service.history(original.id))[0];
  await service.changeAttempt({ itemId: original.id, attemptId: attempt.id, revision: original.revision, note: 'Practice note' });
  const item = await fresh();
  const body = { id: item.id, revision: item.revision, groupId: item.group_id, prompt: item.prompt, outline: 'New outline', starred: true, archived: true };
  await service.saveItem(body); await assert.rejects(service.saveItem(body));
  assert.equal((await service.history(item.id))[0].note, 'Practice note');
  assert.equal((await fresh()).starred, 1); assert.equal((await fresh()).archived, 1);
});
test('existing same-origin protection rejects forged browser origins', () => {
  assert.doesNotThrow(() => requireSameOrigin(new Request('https://weave.example/api/internal/practice', { method: 'POST', headers: { origin: 'https://weave.example' } }), false));
  for (const origin of ['https://other.example', 'null', '']) assert.throws(() => requireSameOrigin(new Request('https://weave.example/api/internal/practice', { method: 'POST', headers: { origin } }), false));
});

test('manual content editing, ordering and archive restore retain whole outlines', async t => {
  const { service } = await fixture(t);
  const { id: setId } = await service.saveSet({ name: 'Personal' });
  const { id: groupId } = await service.saveGroup({ setId, name: 'Category' });
  const outline = 'A complete outline\n\n  Indented detail\n- A list item';
  const { id } = await service.saveItem({ groupId, prompt: 'Question', outline });
  let dashboard = await service.dashboard(String(setId));
  assert.equal(dashboard.items[0].outline, outline);
  await service.saveGroup({ id: groupId, name: 'Renamed category', sortOrder: 5 });
  await service.saveSet({ id: setId, name: 'Renamed set' });
  await service.saveItem({ id, groupId, prompt: 'Renamed question', outline, revision: 0, archived: true, sortOrder: 4 });
  dashboard = await service.dashboard(String(setId));
  assert.equal(dashboard.groups[0].sort_order, 5); assert.equal(dashboard.items[0].sort_order, 4);
  assert.equal(dashboard.sets.find(set => set.id === setId)?.name, 'Renamed set');
  await service.saveItem({ id, groupId, prompt: 'Renamed question', outline, revision: 1, archived: false });
  dashboard = await service.dashboard(String(setId));
  assert.equal(dashboard.items[0].archived, 0); assert.equal(dashboard.items[0].outline, outline);
});

test('whole-history counters and positive progress derive from valid attempts, including unrated ones', async t => {
  const { fresh, record, service, advance } = await fixture(t);
  const sequence = ['fluent', 'unknown', 'fluent', 'shaky', 'unknown', 'fluent', 'unknown', 'shaky', 'fluent', 'unknown', 'unknown'];
  for (const [index, value] of sequence.entries()) {
    if (index) { advance(2); await record('again'); }
    await record('rate', value);
  }
  let item = await fresh();
  assert.equal(item.total_count, 11); assert.equal(item.fluent_count, 4); assert.equal(item.shaky_count, 2); assert.equal(item.unknown_count, 5);
  assert.deepEqual(fluentProgress(item), { score: 80, filled: 4, remaining: 1, status: 'learning' });
  await record('check'); assert.equal((await fresh()).total_count, 11);
  await record('again'); item = await fresh();
  assert.equal(item.total_count, 12); assert.equal(item.fluent_count, 4);
  const latest = (await service.history(item.id))[0];
  await service.changeAttempt({ itemId: item.id, attemptId: latest.id, revision: item.revision, deleted: 1 });
  assert.equal((await fresh()).total_count, 11);
});

test('rating corrections, undo, deletion and restoration recalculate points without duplicate rewards', async t => {
  const { fresh, record, service } = await fixture(t);
  await record('check'); await record('rate', 'fluent'); await record('rate', 'fluent');
  let item = await fresh(); assert.equal(item.fluent_count, 1); assert.equal(fluentProgress(item).score, 20);
  const { undo } = await record('rate', 'unknown'); assert.ok(undo);
  assert.equal(fluentProgress(await fresh()).score, 0);
  await service.changeAttempt(undo); item = await fresh();
  assert.equal(fluentProgress(item).score, 20); assert.equal(item.total_count, 1);
  const attempt = (await service.history(item.id))[0];
  const deleted = await service.changeAttempt({ itemId: item.id, attemptId: attempt.id, revision: item.revision, deleted: 1 });
  assert.equal(fluentProgress(await fresh()).score, 0);
  await service.changeAttempt(deleted.undo); assert.equal(fluentProgress(await fresh()).score, 20);
});

test('points cap at 100; later failed attempts preserve points and change status to review', async t => {
  const { fresh, record, advance } = await fixture(t);
  for (let index = 0; index < 6; index++) { if (index) { advance(2); await record('again'); } await record('rate', 'fluent'); }
  assert.deepEqual(fluentProgress(await fresh()), { score: 100, filled: 5, remaining: 0, status: 'passed' });
  await record('again'); await record('rate', 'unknown');
  assert.deepEqual(fluentProgress(await fresh()), { score: 100, filled: 5, remaining: 0, status: 'review' });
  await record('rate', 'shaky'); assert.equal(fluentProgress(await fresh()).score, 100);
  await record('rate', 'fluent'); assert.equal(fluentProgress(await fresh()).status, 'passed');
});

test('focus queues prioritize weak ratings when shuffled, keep bank order otherwise, and reorder only what is ahead', () => {
  const make = (id: string, current_rating: Rating | null) => ({ id, current_rating }) as PracticeItem;
  const bank = [make('f1', 'fluent'), make('u1', 'unknown'), make('s1', 'shaky'), make('n1', null), make('u2', 'unknown'), make('f2', 'fluent')];
  const ids = bank.map(item => item.id);
  assert.deepEqual(practiceQueue(bank, false), ids);
  const shuffled = practiceQueue(bank, true, () => 0);
  assert.deepEqual(shuffled.map(id => practicePriority(bank.find(item => item.id === id)!.current_rating)), [0, 0, 1, 2, 3, 3]);
  assert.notDeepEqual(shuffled, practiceQueue(bank, true, () => .999));
  assert.deepEqual(bank.map(item => item.id), ids);
  const reordered = reorderQueue(shuffled, 1, bank, false);
  assert.deepEqual(reordered.slice(0, 2), shuffled.slice(0, 2));
  assert.deepEqual(reordered.slice(2), ids.filter(id => !shuffled.slice(0, 2).includes(id)));
});

test('list filters combine category, status and search over codes and scripts', () => {
  const make = (id: string, group_id: string, starred: number, fluent_count: number) => ({ id, group_id, starred, fluent_count, scored_count: fluent_count, code: id.toUpperCase(), question_number: 7, prompt: 'p', outline: '', script: id === 'b' ? 'spoken draft' : '' }) as PracticeItem;
  const bank = [make('a', 'x', 1, 5), make('b', 'x', 0, 4), make('c', 'y', 1, 0)];
  const ids = (...args: [string, 'all' | 'starred' | 'unfinished', string]) => filterItems(bank, ...args).map(item => item.id);
  assert.deepEqual(ids('x', 'all', ''), ['a', 'b']);
  assert.deepEqual(ids('', 'starred', ''), ['a', 'c']);
  assert.deepEqual(ids('', 'unfinished', ''), ['b', 'c']);
  assert.deepEqual(ids('', 'all', 'SPOKEN'), ['b']);
  assert.deepEqual(ids('', 'all', 'q0007'), ['a', 'b', 'c']);
  assert.equal(displayCode({ code: '', question_number: 7 }), 'Q0007');
  assert.equal(displayCode({ code: 'S1-01', question_number: 7 }), 'S1-01');
});

test('question numbers backfill old data without changing UUIDs/history and remain stable after migration retries', async t => {
  const db = new TestDatabase(false); t.after(() => db.raw.close());
  db.raw.exec(`INSERT INTO practice_sets VALUES ('s','Old','2026-01-01');
    INSERT INTO practice_groups (id,set_id,name,name_key) VALUES ('g','s','G','G');
    INSERT INTO practice_items (id,group_id,prompt,prompt_key,sort_order) VALUES ('b','g','B','B',1),('a','g','A','A',0);
    INSERT INTO practice_attempts (id,item_id,rating,study_day,created_at) VALUES ('history','a','shaky','2026-11-27','2026-11-27T03:00:00Z');`);
  const oldItems = db.raw.prepare('SELECT * FROM practice_items ORDER BY id').all(), oldHistory = db.raw.prepare('SELECT * FROM practice_attempts').all();
  const migration = readFileSync(new URL('../migrations/0014_practice_question_numbers.sql', import.meta.url), 'utf8');
  db.raw.exec(migration);
  const numbers = db.raw.prepare('SELECT * FROM practice_question_numbers ORDER BY number').all();
  assert.deepEqual(numbers.map(row => row.item_id), ['a', 'b']);
  db.raw.exec(migration);
  assert.deepEqual(db.raw.prepare('SELECT * FROM practice_question_numbers ORDER BY number').all(), numbers);
  assert.deepEqual(db.raw.prepare('SELECT * FROM practice_items ORDER BY id').all(), oldItems);
  assert.deepEqual(db.raw.prepare('SELECT * FROM practice_attempts').all(), oldHistory);
  db.raw.exec("DELETE FROM practice_items WHERE id='b'; INSERT INTO practice_items (id,group_id,prompt,prompt_key) VALUES ('c','g','C','C');");
  const next = db.raw.prepare("SELECT number FROM practice_question_numbers WHERE item_id='c'").get()!;
  assert.ok(Number(next.number) > Number(numbers[1].number));
  assert.equal(questionCode({ question_number: 1 }), 'Q0001');
  assert.equal(questionCode({ question_number: 10000 }), 'Q10000');
});

test('numbers are global, survive edits/archives/reordering and duplicate imports do not allocate new codes', async t => {
  const { service, setId, fresh, db } = await fixture(t);
  const before = await fresh(), code = questionCode(before);
  await service.saveItem({ id: before.id, revision: before.revision, groupId: before.group_id, prompt: 'Renamed', outline: before.outline, sortOrder: 100, archived: true });
  let item = (await service.dashboard(setId)).items.find(item => item.id === before.id)!;
  assert.equal(questionCode(item), code);
  const allocated = db.raw.prepare('SELECT * FROM practice_question_numbers ORDER BY number').all();
  await service.importContent(setId, material, false);
  const repeated = await service.exportSnapshot(setId);
  assert.equal(repeated.items.find(item => item.id === before.id)?.question_number, before.question_number);
  // The renamed original remains archived; only its old prompt may be imported as a new identity.
  const allNumbers = repeated.items.map(item => item.question_number);
  assert.equal(new Set(allNumbers).size, allNumbers.length);
  assert.ok(allNumbers.every(number => Number.isSafeInteger(number) && number > 0));
  const secondSet = String((await service.saveSet({ name: 'Second' })).id);
  await service.importContent(secondSet, '# A\nQ: Another question', false);
  const second = (await service.dashboard(secondSet)).items[0];
  assert.ok(second.question_number > Math.max(...allocated.map(row => Number(row.number))));
  const noChange = db.raw.prepare('SELECT * FROM practice_question_numbers ORDER BY number').all();
  await service.importContent(secondSet, '# A\nQ: Another question', false);
  assert.deepEqual(db.raw.prepare('SELECT * FROM practice_question_numbers ORDER BY number').all(), noChange);
});

test('export includes archived content, deleted/unrated history, Unicode notes and a consistent readable score', async t => {
  const { service, record, fresh, setId } = await fixture(t);
  await record('rate', 'fluent'); await record('again'); await record('rate', 'fluent');
  const current = await fresh(), history = await service.history(current.id);
  const note = '日本語 😀\n```json\n# preserve this\n```';
  await service.changeAttempt({ itemId: current.id, attemptId: history[0].id, revision: current.revision, note, deleted: 1 });
  await record('again');
  const group = (await service.dashboard(setId)).groups.find(group => group.id === current.group_id)!;
  await service.saveGroup({ id: group.id, name: group.name, archived: true });
  const snapshot = await service.exportSnapshot(setId), output = exportMarkdown(snapshot);
  assert.equal(snapshot.items.length, 3); assert.equal(snapshot.groups.find(value => value.id === group.id)?.archived, 1);
  assert.equal(snapshot.attempts.length, 3); assert.equal(snapshot.attempts.find(value => value.id === history[0].id)?.note, note);
  assert.equal(snapshot.attempts.find(value => value.id === history[0].id)?.deleted, 1);
  assert.ok(output.includes(`#### ${questionCode(snapshot.items.find(item => item.id === current.id)!)}（已归档）`));
  assert.ok(output.includes('统计：共练 2 次；流畅 1 次；卡顿 0 次；不会 0 次；未评级 1 次。'));
  assert.ok(output.includes('流畅进度 20/100'));
  assert.ok(output.includes('另有 1 条已删除记录'));
  assert.ok(output.includes(JSON.stringify(note)));
  assert.ok(output.includes('"study_day"')); assert.ok(output.includes('"sequence"')); assert.ok(output.includes('"revision"'));
  assert.ok(output.includes('"numbering_last_allocated"'));
  // Japanese wording around the same data: every fenced block (texts, metadata, history) is identical.
  const japanese = exportMarkdown(snapshot, 'ja'), blocks = (text: string) => text.match(/^(`{3,})\w*\n[\s\S]*?\n\1$/gm);
  assert.deepEqual(blocks(japanese), blocks(output));
  assert.ok(japanese.includes('統計：練習 2回／スムーズ 1回／つかえた 0回／答えられない 0回／未評価 1回'));
  assert.ok(japanese.includes('スムーズ進捗 20/100')); assert.ok(japanese.includes('削除済みの記録が 1件'));
  assert.doesNotMatch(japanese.replace(/^(`{3,})\w*\n[\s\S]*?\n\1$/gm, ''), /[题练习记录]{2}|导出|归档|流畅|卡顿|关键词|参考稿/u);
  const again = await service.exportSnapshot(setId);
  assert.deepEqual(again.attempts, snapshot.attempts); assert.deepEqual(again.items, snapshot.items);
});

test('export scopes are isolated, empty exports work, and Markdown fences preserve arbitrary outlines', async t => {
  const { service, setId } = await fixture(t);
  const extra = String((await service.saveSet({ name: 'Other [bank]' })).id);
  const outline = 'First\n\n  Indented\n```text\n# Literal heading\n```\nA: Q: - More';
  await service.importContent(extra, `# X\nQ: Literal\nA:\nFirst\n\n  Indented\n\\\x60\x60\x60text\n\\# Literal heading\n\\\x60\x60\x60\n\\A: Q: - More`, false);
  const current = await service.exportSnapshot(setId), all = await service.exportSnapshot();
  assert.equal(current.sets.length, 1); assert.equal(current.items.length, 3);
  assert.equal(all.sets.length, 2); assert.equal(all.items.length, 4);
  const item = all.items.find(item => item.prompt === 'Literal')!;
  assert.equal(item.outline, outline);
  const markdown = exportMarkdown(all);
  assert.ok(markdown.includes('````text\n' + outline + '\n````'));
  assert.equal((markdown.match(/^#### Q\d+/gm) ?? []).length, 4);
  assert.ok(markdown.includes('Other \\[bank\\]'));
  await assert.rejects(service.exportSnapshot('missing'), (error: unknown) => error instanceof PracticeError && error.status === 404);
  const empty = String((await service.saveSet({ name: 'Empty' })).id);
  assert.equal((await service.exportSnapshot(empty)).items.length, 0);
  assert.ok(exportMarkdown(await service.exportSnapshot(empty)).includes('0 道题'));
});

test('dashboard and export can combine several selected practice sets', async t => {
  const db = new TestDatabase(); t.after(() => db.raw.close());
  const service = new PracticeService(db, () => new Date('2026-11-30T12:00:00+09:00'));
  const { id: first } = await service.saveSet({ name: 'General' });
  const { id: second } = await service.saveSet({ name: 'Company' });
  await service.importContent(String(first), '# A\nQ: one\n# B\nQ: two', false);
  await service.importContent(String(second), '# C\nQ: three', false);
  const both = await service.dashboard([String(second), String(first)]);
  // Selection follows the bank's own set order, not the request order.
  const order = both.sets.map(set => set.id);
  assert.deepEqual(both.setIds, order);
  assert.equal(both.setId, order[0]);
  assert.deepEqual(both.groups.map(group => group.name), order[0] === first ? ['A', 'B', 'C'] : ['C', 'A', 'B']);
  assert.equal(both.items.length, 3);
  const single = await service.dashboard(String(second));
  assert.deepEqual(single.setIds, [second]);
  assert.deepEqual(single.items.map(item => item.prompt), ['three']);
  assert.deepEqual((await service.dashboard()).setIds, [order[0]]);
  await assert.rejects(service.dashboard([String(first), 'missing']), PracticeError);
  const exported = await service.exportSnapshot([String(first), String(second)]);
  assert.equal(exported.sets.length, 2);
  assert.equal(exported.items.length, 3);
  assert.equal((await service.exportSnapshot(String(second))).items.length, 1);
});

test('upgrade migration keeps existing questions, numbers and attempts and adds empty fields', async t => {
  const db = new TestDatabase(true, false); t.after(() => db.raw.close());
  db.raw.exec(`INSERT INTO practice_sets VALUES ('s','Old','2026-01-01');
    INSERT INTO practice_groups (id,set_id,name,name_key) VALUES ('g','s','G','G');
    INSERT INTO practice_items (id,group_id,prompt,prompt_key,outline,starred) VALUES ('a','g','A','A','kept',1);
    INSERT INTO practice_attempts (id,item_id,rating,study_day,created_at,deleted) VALUES ('h','a','fluent','2026-11-27','2026-11-27T03:00:00Z',1);`);
  const item = db.raw.prepare('SELECT * FROM practice_items').get()!, history = db.raw.prepare('SELECT * FROM practice_attempts').all();
  db.raw.exec(readFileSync(new URL('../migrations/0018_practice_upgrade.sql', import.meta.url), 'utf8'));
  assert.deepEqual({ ...db.raw.prepare('SELECT * FROM practice_items').get()! }, { ...item, code: '', script: '', reference_url: '' });
  assert.deepEqual(db.raw.prepare('SELECT * FROM practice_attempts').all(), history);
  for (const name of ['0019_practice_question_type', '0024_practice_companies']) db.raw.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'));
  assert.deepEqual(db.raw.prepare('SELECT * FROM practice_attempts').all().map(row => ({ ...row })), history.map(row => ({ ...row, variant_id: null })));
  const dashboard = await new PracticeService(db).dashboard();
  assert.equal(dashboard.items[0].question_number, 1); assert.equal(dashboard.dailyGoal, 5);
});

test('import parses ids, codes, links and scripts from Markdown and JSON, with escapes', () => {
  const parsed = parseImport('# A\nQ: One\nID: Q0001\nCODE: A01\nURL: https://example.com/d#x\nA:\nOutline\nURL: stays text\n\\S:\nS:\nScript\n\\A:');
  assert.deepEqual(parsed.errors, []);
  const item = parsed.groups[0].items[0];
  assert.deepEqual([item.ref, item.code, item.reference_url, item.outline, item.script], ['Q0001', 'A01', 'https://example.com/d#x', 'Outline\nURL: stays text\nS:', 'Script\nA:']);
  const json = parseImport(JSON.stringify([{ category: 'A', question: 'One', question_number: 1, code: 'A01', script: 'Script' }]));
  assert.deepEqual(json.errors, []); assert.equal(json.groups[0].items[0].ref, 'Q0001');
  for (const bad of ['[{"category":"A"}]', '[{"category":"A","question":"q","extra":1}]', '{bad', '# A\nQ: x\nURL: javascript:alert(1)', '# A\nQ: x\nS:\nA:', '# A\nQ: x\nCODE: 1\nCODE: 2'])
    assert.ok(parseImport(bad).errors.length, bad);
});

test('upsert matches by number, code, then text; keeps omitted fields and history; archives before and after', async t => {
  const { service, setId, record, fresh } = await fixture(t);
  await record('rate', 'fluent');
  const original = await fresh(), history = await service.history(original.id);
  const first = await service.importContent(setId, `# 面接\nQ: ${original.prompt}\nCODE: A01\nS:\ndraft`, false);
  assert.deepEqual([first.added, first.updated, first.unchanged], [0, 1, 0]);
  let item = await fresh();
  assert.equal(item.outline, original.outline); assert.equal(item.code, 'A01'); assert.equal(item.script, 'draft');
  // The code finds the question even after its text and category change.
  const preview = await service.importContent(setId, '# 移動先\nQ: 新しい質問\nCODE: A01\n# 技術\nQ: 追加', true);
  assert.deepEqual([preview.added, preview.updated, preview.imported], [1, 1, false]);
  assert.equal((await service.imports()).length, 2);
  await service.importContent(setId, '# 移動先\nQ: 新しい質問\nCODE: A01\n# 技術\nQ: 追加', false);
  const moved = (await service.dashboard(setId)).items.find(value => value.id === original.id)!;
  assert.equal(moved.prompt, '新しい質問'); assert.equal(moved.question_number, original.question_number); assert.equal(moved.script, 'draft'); assert.equal(moved.fluent_count, 1);
  assert.deepEqual(await service.history(original.id), history);
  const byNumber = await service.importContent(setId, `# 移動先\nQ: 番号で更新\nID: ${questionCode(original)}`, false);
  assert.equal(byNumber.updated, 1);
  const records = await service.imports();
  assert.deepEqual(records.map(value => [value.added, value.updated]), [[0, 1], [1, 1], [0, 1], [3, 0]]);
  const changes = await service.importChanges(records[1].id);
  assert.deepEqual(changes[0].before, { prompt: original.prompt, group: '面接' });
  assert.deepEqual(changes[0].after, { prompt: '新しい質問', group: '移動先' });
  assert.equal(changes[1].kind, 'added'); assert.ok(changes[1].question_number);
  // Repeating an import changes nothing and records nothing.
  const again = await service.importContent(setId, `# 移動先\nQ: 番号で更新\nID: ${original.id}`, false);
  assert.deepEqual([again.updated, again.unchanged], [0, 1]); assert.equal((await service.imports()).length, 4);
});

test('unsafe upserts are rejected whole, including a question changed during the import', async t => {
  const { db, service, setId, fresh } = await fixture(t);
  const item = await fresh(), before = (await service.dashboard(setId)).items;
  for (const source of ['# 面接\nQ: x\nID: Q9999', `# 面接\nQ: 質問はありますか？\nID: ${questionCode(item)}`, '# 面接\nQ: n1\nCODE: Z\nQ: n2\nCODE: Z'])
    assert.ok((await service.importContent(setId, source, false)).errors.length, source);
  await service.saveItem({ id: item.id, revision: item.revision, groupId: item.group_id, prompt: item.prompt, outline: item.outline, archived: true });
  assert.ok((await service.importContent(setId, `# 面接\nQ: ${item.prompt}\nA:\nother`, false)).errors.length);
  await service.saveItem({ id: item.id, revision: item.revision + 1, groupId: item.group_id, prompt: item.prompt, outline: item.outline, archived: false });
  const batch = db.batch.bind(db);
  db.batch = async statements => { db.raw.prepare('UPDATE practice_items SET revision=revision+1 WHERE id=?').run(item.id); return batch(statements); };
  await assert.rejects(service.importContent(setId, `# New\nQ: added\n# 面接\nQ: ${item.prompt}\nA:\nother`, false), (error: unknown) => error instanceof PracticeError && error.status === 409);
  const after = await service.dashboard(setId);
  assert.equal(after.items.length, before.length); assert.equal(after.groups.length, 2); assert.equal((await fresh()).outline, item.outline); assert.equal((await service.imports()).length, 1);
});

test('focus practice creates one record per visit, corrects it on re-rating, and retries safely', async t => {
  const { service, fresh } = await fixture(t);
  const id = crypto.randomUUID(), day = '2026-11-27';
  let item = await fresh();
  const body = { itemId: item.id, revision: item.revision, day, id, rating: 'shaky', note: 'word' };
  await service.practice(body); await service.practice(body);
  item = await fresh(); assert.equal(item.today_count, 1);
  await service.practice({ ...body, revision: item.revision, rating: 'fluent' });
  await assert.rejects(service.practice({ ...body, rating: 'unknown' }));
  item = await fresh(); assert.equal(item.today_count, 1); assert.equal(item.current_rating, 'fluent');
  assert.equal((await service.history(item.id))[0].note, 'word');
  await service.practice({ ...body, id: crypto.randomUUID(), revision: item.revision });
  assert.equal((await fresh()).today_count, 2);
});

test('daily goal, batch changes and item links are validated', async t => {
  const { service, setId, fresh } = await fixture(t);
  await service.saveGoal({ goal: 8 }); assert.equal((await service.dashboard(setId)).dailyGoal, 8);
  await assert.rejects(service.saveGoal({ goal: 0 }));
  const items = (await service.dashboard(setId)).items.map(item => ({ id: item.id, revision: item.revision }));
  await assert.rejects(service.bulk({ items: [items[0], { ...items[1], revision: 9 }], starred: true }));
  assert.equal((await fresh()).starred, 0);
  await service.bulk({ items, starred: true });
  assert.ok((await service.dashboard(setId)).items.every(item => item.starred === 1));
  const item = await fresh(), body = { id: item.id, groupId: item.group_id, prompt: item.prompt, outline: item.outline };
  await assert.rejects(service.saveItem({ ...body, revision: item.revision, reference_url: 'javascript:alert(1)' }));
  await service.saveItem({ ...body, revision: item.revision, code: 'A01', script: 's', reference_url: 'https://example.com' });
  await service.saveItem({ ...body, revision: item.revision + 1 });
  assert.equal((await fresh()).script, 's'); assert.equal((await fresh()).code, 'A01');
});


test('inline fields enforce all server limits and allow clearing optional content', () => {
  for (const field of Object.keys(fieldLimits) as (keyof typeof fieldLimits)[]) {
    const value = field === 'reference_url' ? 'https://example.com/' + 'a'.repeat(fieldLimits[field] - 'https://example.com/'.length) : 'a'.repeat(fieldLimits[field]);
    assert.doesNotThrow(() => validateField(field, value));
    assert.throws(() => validateField(field, value + 'aa'));
    if (field !== 'prompt') assert.doesNotThrow(() => validateField(field, ''));
  }
  assert.throws(() => validateField('prompt', '  '));
  for (const url of ['javascript:alert(1)', 'data:text/html,hello', 'ftp://example.com', '/relative']) assert.throws(() => validateField('reference_url', url));
  for (const url of ['http://example.com', 'https://example.com/path']) assert.doesNotThrow(() => validateField('reference_url', url));
});

test('inline item writes preserve other fields, attempt history and revision conflicts', async t => {
  const { service, fresh, record, db } = await fixture(t);
  await record('rate', 'fluent');
  const original = await fresh();
  await service.saveItem({ ...itemBody(original), code: 'EDIT-1', script: 'Original script', reference_url: 'https://example.com', starred: true, sortOrder: 7 });
  const before = await fresh(), history = await service.history(before.id);
  await service.saveItem({ ...itemBody(before), prompt: 'Updated in place' });
  const after = await fresh();
  assert.equal(after.prompt, 'Updated in place');
  for (const field of ['id', 'question_number', 'group_id', 'outline', 'code', 'script', 'reference_url', 'starred', 'archived', 'sort_order', 'fluent_count', 'total_count'] as const) assert.equal(after[field], before[field], field);
  assert.deepEqual(await service.history(after.id), history);
  assert.equal(after.revision, before.revision + 1);
  await assert.rejects(service.saveItem({ ...itemBody(before), script: 'Stale draft' }), /修改|更新|版本/);
  assert.equal((await fresh()).script, 'Original script');
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS count FROM practice_attempts').get()!.count, 1);
});


test('0019 backfills the independent question type without altering existing content or history', async t => {
  const db = new TestDatabase(true, false); t.after(() => db.raw.close());
  db.raw.exec(readFileSync(new URL('../migrations/0018_practice_upgrade.sql', import.meta.url), 'utf8'));
  db.raw.exec("INSERT INTO practice_sets(id,name,created_at) VALUES('sample-set','Sample','2026-12-01T00:00:00Z'); INSERT INTO practice_groups(id,set_id,name,name_key) VALUES('sample-group','sample-set','A. Sample','A. Sample'); INSERT INTO practice_items(id,group_id,prompt,prompt_key) VALUES('sample-item','sample-group','Fictional question','Fictional question'); INSERT INTO practice_attempts(id,item_id,rating,study_day,created_at) VALUES('sample-attempt','sample-item','fluent','2026-12-01','2026-12-01T00:00:00Z')");
  const before = db.raw.prepare('SELECT * FROM practice_items').get(), history = db.raw.prepare('SELECT * FROM practice_attempts').all();
  db.raw.exec(readFileSync(new URL('../migrations/0019_practice_question_type.sql', import.meta.url), 'utf8'));
  assert.deepEqual({ ...db.raw.prepare('SELECT * FROM practice_items').get() }, { ...before, question_type: '' });
  assert.deepEqual(db.raw.prepare('SELECT * FROM practice_attempts').all(), history);
});

test('question types save, retain omitted values, clear explicitly, search and export', async t => {
  const { service, setId, fresh } = await fixture(t);
  let item = await fresh();
  await service.saveItem({ ...itemBody(item), question_type: '架空の分類型' }); item = await fresh();
  assert.equal(item.question_type, '架空の分類型'); assert.equal(itemBody(item).question_type, item.question_type);
  assert.equal(filterItems([item], '', 'all', '架空の分類型').length, 1);
  const body: Record<string, unknown> = itemBody(item); delete body.question_type;
  await service.saveItem(body); item = await fresh(); assert.equal(item.question_type, '架空の分類型');
  const snapshot = await service.exportSnapshot(setId); assert.equal(snapshot.items.find(value => value.id === item.id)?.question_type, item.question_type);
  assert.ok(exportMarkdown(snapshot).includes('架空の分類型'));
  await assert.rejects(service.saveItem({ ...itemBody(item), question_type: 'x'.repeat(41) }));
  assert.throws(() => validateField('question_type', 'x'.repeat(41)));
  await service.saveItem({ ...itemBody(item), question_type: '' }); assert.equal((await fresh()).question_type, '');
});

test('Markdown TYPE and JSON question_type support escaping, limits and import archives', async t => {
  const { service, setId, fresh } = await fixture(t); const item = await fresh();
  const source = `# Fictional category\nQ: Fictional sample\nID: ${questionCode(item)}\nTYPE: 经历行动型\nA:\n\\TYPE: literal hint`;
  const parsed = parseImport(source); assert.deepEqual(parsed.errors, []); assert.equal(parsed.groups[0].items[0].outline, 'TYPE: literal hint');
  const preview = await service.importContent(setId, source, true); assert.equal(preview.changes[0].before?.question_type, ''); assert.equal(preview.changes[0].after.question_type, '经历行动型');
  await service.importContent(setId, source, false); assert.equal((await fresh()).question_type, '经历行动型');
  const records = await service.imports(); const changes = await service.importChanges(records[0].id);
  assert.ok(changes.some(change => change.after.question_type === '经历行动型'));
  const json = JSON.stringify([{ category: 'Fictional category', question: 'Fictional sample', question_type: '判断选择型' }]);
  assert.equal(parseImport(json).groups[0].items[0].question_type, '判断选择型');
  assert.ok(parseImport(source.replace('经历行动型', 'x'.repeat(41))).errors.length);
});

test('plain templates accept category declarations, optional headers, empty and multiline hints and TSV', () => {
  const source = 'A. 示例大类甲\nF. 示例大类乙\n标号\n题目\n题目分类\n关键词提示（日语版）\n对应主干大类\nA01\nサンプルの質問です。\n经历行动型\nキーワード一 / キーワード二\n補足ヒント\nF02\n別の質問ですか。\n判断选择型';
  const parsed = parseImport(source); assert.deepEqual(parsed.errors, []); assert.equal(parsed.count, 2);
  assert.equal(parsed.groups[0].items[0].outline, 'キーワード一 / キーワード二\n補足ヒント'); assert.equal(parsed.groups[1].items[0].outline, '');
  const reservedHint = parseImport('A. Fictional\nA01\nSample\n经历行动型\n# literal hint\nQ: literal hint'); assert.deepEqual(reservedHint.errors, []); assert.equal(reservedHint.groups[0].items[0].outline, '# literal hint\nQ: literal hint');
  const tsv = parseImport('标号\t题目\t题目分类\t关键词提示\nS1-01\t架空の質問\t观点假设型\t\nS1-02\t別の架空質問\t质询压力型\tヒント');
  assert.deepEqual(tsv.errors, []); assert.equal(tsv.count, 2); assert.equal(tsv.groups[0].prefix, 'S'); assert.equal(tsv.groups[0].items[1].outline, 'ヒント');
});

test('plain templates reject malformed records with source line numbers', () => {
  assert.ok(parseImport('A. Sample\nA01\nSample question\nInvalid type').errors.some(error => error.line === 4));
  assert.ok(parseImport('A01\nSample question').errors.some(error => error.line === 1));
  assert.ok(parseImport('A01\tSample\t经历行动型').errors.some(error => error.line === 1));
  assert.ok(parseImport('A. First\nA. Second\nA01\nSample\n经历行动型').errors.some(error => error.line === 2));
});

test('plain template planner resolves existing prefixes and applies normal name matching for declarations', async t => {
  const { service, setId } = await fixture(t);
  const { id: groupId } = await service.saveGroup({ setId, name: 'A. 示例大类甲' });
  const source = 'A01\n架空の質問です。\n经历行动型\nヒント';
  assert.deepEqual(parseImport(source).errors, []);
  const preview = await service.importContent(setId, source, true); assert.deepEqual(preview.errors, []); assert.equal(preview.changes[0].after.group, 'A. 示例大类甲');
  await service.importContent(setId, source, false);
  let item = (await service.dashboard(setId)).items.find(value => value.code === 'A01')!; assert.equal(item.group_id, groupId);
  const changed = source.replace('经历行动型', '判断选择型');
  const update = await service.importContent(setId, changed, false); assert.equal(update.updated, 1);
  item = (await service.dashboard(setId)).items.find(value => value.id === item.id)!; assert.equal(item.question_type, '判断选择型');
  const named = await service.importContent(setId, 'A. 示例另一类\nA02\n別の架空質問\n观点假设型', false); assert.deepEqual(named.errors, []);
  const dashboard = await service.dashboard(setId); assert.notEqual(dashboard.items.find(value => value.code === 'A02')?.group_id, groupId);
  const missing = await service.importContent(setId, 'Z01\n架空質問\n经历行动型', true); assert.equal(missing.errors[0].line, 1);
  const ambiguous = await service.importContent(setId, 'A03\n架空質問三\n经历行动型', true); assert.equal(ambiguous.errors[0].line, 1);
});


test('queued inline saves rebase unrelated fields and keep drafts safe after a conflicting field change', async t => {
  const { fresh } = await fixture(t), original = await fresh();
  const afterTitle = { ...original, prompt: 'Fictional revised question', revision: original.revision + 1 };
  const outlineWrite = itemUpdateBody(original, afterTitle, { outline: 'Fictional hint' });
  assert.equal(outlineWrite.revision, afterTitle.revision); assert.equal(outlineWrite.prompt, afterTitle.prompt); assert.equal(outlineWrite.outline, 'Fictional hint');
  assert.throws(() => itemUpdateBody(original, afterTitle, { prompt: 'Draft question' }));
  const afterType = { ...afterTitle, question_type: '架空分類型', revision: afterTitle.revision + 1 };
  assert.equal(itemUpdateBody(original, afterType, { code: 'A01' }).question_type, '架空分類型');
  assert.throws(() => itemUpdateBody(original, afterType, { question_type: '別の分類型' }));
  assert.equal(itemUpdateBody(afterType, afterType, { group_id: 'fictional-group' }).groupId, 'fictional-group');
});

test('interviews and plans persist, retry safely, validate dates and archive instead of deleting', async t => {
  const { service, setId, setNow } = await fixture(t);
  const groupId = (await service.dashboard(setId)).groups[0].id;
  const interview = { action: 'interview', mode: 'create', id: crypto.randomUUID(), company: ' Example Co ', stage: '二次面接', day: '2026-12-10', source: 'Q0001\nQ0002' };
  await service.execute(interview); await service.execute(interview);
  await assert.rejects(service.execute({ ...interview, company: 'Other' }), PracticeError);
  await assert.rejects(service.execute({ ...interview, id: crypto.randomUUID(), day: '2026-02-30' }), PracticeError);
  await assert.rejects(service.execute({ ...interview, id: crypto.randomUUID(), company: ' ' }), PracticeError);
  let data = await service.dashboard(setId);
  assert.equal(data.interviews.length, 1); assert.equal(data.interviews[0].company, 'Example Co'); assert.equal(data.interviews[0].archived, 0);
  await service.execute({ ...interview, mode: 'update', day: '2026-12-11', note: 'remember' });
  await service.execute({ action: 'interview', mode: 'archive', id: interview.id });
  data = await service.dashboard(setId);
  assert.equal(data.interviews[0].day, '2026-12-11'); assert.equal(data.interviews[0].note, 'remember'); assert.equal(data.interviews[0].archived, 1);

  const plan = { action: 'plan', mode: 'create', id: crypto.randomUUID(), day: '2026-11-28', title: 'Review', groupIds: [groupId, groupId], source: '' };
  await assert.rejects(service.execute({ ...plan, id: crypto.randomUUID(), groupIds: [] }), /请选择模块或粘贴题号/);
  await service.execute(plan); await service.execute(plan);
  data = await service.dashboard(setId);
  assert.equal(data.plans.length, 1); assert.deepEqual(JSON.parse(data.plans[0].group_ids), [groupId]);
  await service.execute({ action: 'plan', mode: 'move', id: plan.id, day: '2026-11-30' });
  await service.execute({ action: 'plan', mode: 'done', id: plan.id });
  data = await service.dashboard(setId);
  assert.equal(data.plans[0].day, '2026-11-30'); assert.equal(data.plans[0].done, 1);
  // Done plans drop out after a month; open ones stay; archived ones never show.
  setNow('2027-01-15T12:00:00+09:00');
  assert.equal((await service.dashboard(setId)).plans.length, 0);
  await service.execute({ action: 'plan', mode: 'undone', id: plan.id });
  assert.equal((await service.dashboard(setId)).plans.length, 1);
  await service.execute({ action: 'plan', mode: 'archive', id: plan.id });
  assert.equal((await service.dashboard(setId)).plans.length, 0);
  await assert.rejects(service.execute({ action: 'plan', mode: 'done', id: 'missing' }), /找不到计划/);
});

test('a fluent answer scores only 1.5 hours or more after the last scoring answer', async t => {
  const { fresh, record, advance } = await fixture(t);
  await record('rate', 'fluent');
  advance(1); await record('again'); await record('rate', 'fluent');
  let item = await fresh();
  assert.equal(item.fluent_count, 2); assert.equal(item.scored_count, 1); assert.equal(fluentProgress(item).score, 20);
  // Measured from the last answer that scored, so practising every hour still scores every other time.
  advance(1); await record('again'); await record('rate', 'fluent');
  item = await fresh(); assert.equal(item.scored_count, 2); assert.equal(fluentProgress(item).score, 40);
  advance(1); await record('again'); await record('rate', 'fluent');
  assert.equal((await fresh()).scored_count, 2);
  assert.equal(scoredFluentCount([
    { rating: 'fluent', created_at: '2026-12-01T00:00:00Z', deleted: 0 }, { rating: 'fluent', created_at: '2026-12-01T00:30:00Z', deleted: 1 },
    { rating: 'shaky', created_at: '2026-12-01T01:00:00Z', deleted: 0 }, { rating: 'fluent', created_at: '2026-12-01T01:30:00Z', deleted: 0 },
    { rating: 'fluent', created_at: '2026-12-01T02:00:00Z', deleted: 0 }, { rating: 'fluent', created_at: '2026-12-01T03:00:00Z', deleted: 0 },
  ]), 3);
});

test('saved code lists store Q-numbers and show own codes', () => {
  const refs = [{ code: 'A01', question_number: 1 }, { code: 'B01', question_number: 2 }, { code: 'B01', question_number: 3, hidden: true },
    { code: 'C01', question_number: 4 }, { code: 'C01', question_number: 5 }, { code: '', question_number: 6 }];
  // A01 is unique; B01 has one visible copy; C01 is ambiguous and stays as typed; unknown lines stay too.
  assert.equal(storedCodeList('- A01 自己紹介\nb01\nC01\nQ0006\nX99\n', refs), 'Q0001\nQ0002\nC01\nQ0006\nX99\n');
  // Display swaps back only codes that are unique, so saving the shown text again gives the same Q-numbers.
  assert.equal(displayCodeList('Q0001\nQ0002\nQ0004\nQ0006\nX99', refs), 'A01\nQ0002\nQ0004\nQ0006\nX99');
});
