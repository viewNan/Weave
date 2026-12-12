import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { companyProgress, PracticeError, studyDay } from '../features/practice/domain.ts';
import { PracticeService, type PracticeDatabase, type Statement } from '../features/practice/service.ts';

// The service's real SQL against SQLite with every practice migration, including D1-style atomic batches.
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
  constructor() {
    this.raw.exec('PRAGMA foreign_keys=ON');
    for (const name of ['0013_practice', '0014_practice_question_numbers', '0018_practice_upgrade', '0019_practice_question_type', '0020_practice_content_history', '0021_practice_templates', '0022_practice_planner', '0024_practice_companies'])
      this.raw.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'));
  }
  prepare(sql: string) { return new SqlStatement(this.raw, sql); }
  async batch(statements: Statement[]) {
    this.raw.exec('BEGIN');
    try { const result = statements.map(statement => (statement as SqlStatement).rawRun()); this.raw.exec('COMMIT'); return result; }
    catch (error) { this.raw.exec('ROLLBACK'); throw error; }
  }
}

const general = '# 基本\nQ: 自己紹介をしてください。\nCODE: A01\nA:\n通用の要点\nQ: なぜ弊社なのですか。\nCODE: SA05\n';
const company = '# 志望動機\nQ: 志望動機を教えてください。\nCODE: K01\nA:\n共通の書き出し\n# Panasonic｜OJT\nQ: OJTで学びたいことは？\nCODE: G02\n';

async function fixture(t: { after: (fn: () => void) => void }) {
  const db = new TestDatabase(); t.after(() => db.raw.close());
  let now = new Date('2026-12-12T12:00:00+09:00');
  const service = new PracticeService(db, () => now);
  const { id: generalSet } = await service.saveSet({ name: '通用面试题库' });
  const { id: companySet } = await service.saveSet({ name: '企业专用题库' });
  await service.importContent(String(generalSet), general, false);
  await service.importContent(String(companySet), company, false);
  const all = async () => service.dashboard([String(generalSet), String(companySet)]);
  const byCode = async (code: string) => (await all()).items.find(item => item.code === code)!;
  return { db, service, all, byCode, generalSet: String(generalSet), companySet: String(companySet), advance: (hours: number) => { now = new Date(now.getTime() + hours * 3_600_000); }, day: () => studyDay(now) };
}

test('a company list uses the shared answer for general questions and a variant for company-bank questions', async t => {
  const { service, all, byCode, companySet } = await fixture(t);
  const companyId = crypto.randomUUID();
  await service.execute({ action: 'company', mode: 'create', id: companyId, name: 'Panasonic' });
  await service.execute({ action: 'company', mode: 'create', id: companyId, name: 'Panasonic' });
  await assert.rejects(service.execute({ action: 'company', mode: 'create', id: crypto.randomUUID(), name: ' panasonic ' }), PracticeError);
  const self = await byCode('A01'), motive = await byCode('K01');
  await service.execute({ action: 'company_items', mode: 'add', companyId, itemIds: [self.id, motive.id] });
  const data = await all();
  assert.equal(data.companies.length, 1); assert.equal(data.companySetId, companySet);
  const [first, second] = data.companyItems;
  assert.equal(first.id, self.id); assert.equal(first.variant_id, null); assert.equal(first.outline, '通用の要点');
  assert.equal(second.id, motive.id); assert.ok(second.variant_id); assert.equal(second.outline, '', 'a new variant starts empty');
  assert.equal(second.prompt, motive.prompt, 'the prompt always comes from the question');
  assert.ok(first.group_name && second.group_name, 'rows carry their category name for grouping on the company page');
  assert.equal(second.shared_outline, motive.outline, 'the shared answer stays visible for comparison');
});

test('variant practice is scored apart from the shared answer, and switching back keeps its history', async t => {
  const { service, all, byCode, advance, day } = await fixture(t);
  const companyId = crypto.randomUUID();
  await service.execute({ action: 'company', mode: 'create', id: companyId, name: 'Panasonic' });
  const motive = await byCode('K01');
  await service.execute({ action: 'company_items', mode: 'add', companyId, itemIds: [motive.id] });
  let row = (await all()).companyItems[0];
  await service.execute({ action: 'variant', mode: 'save', variantId: row.variant_id, revision: row.variant_revision, outline: 'Panasonic の要点' });
  await assert.rejects(service.execute({ action: 'variant', mode: 'save', variantId: row.variant_id, revision: row.variant_revision, outline: 'stale' }), (error: unknown) => error instanceof PracticeError && error.status === 409);
  for (let index = 0; index < 2; index++) {
    row = (await all()).companyItems[0];
    await service.execute({ action: 'practice', itemId: row.id, variantId: row.variant_id, revision: row.revision, day: day(), id: crypto.randomUUID(), rating: 'fluent' });
    advance(2);
  }
  const data = await all();
  row = data.companyItems[0];
  assert.equal(row.outline, 'Panasonic の要点'); assert.equal(row.scored_count, 2); assert.equal(row.total_count, 2);
  const shared = data.items.find(item => item.id === motive.id)!;
  assert.equal(shared.scored_count, 0); assert.equal(shared.total_count, 0, 'variant attempts never count for the shared answer');
  assert.equal((await service.history(motive.id, row.variant_id)).length, 2);
  assert.equal((await service.history(motive.id)).length, 0);

  await service.execute({ action: 'variant', mode: 'shared', companyId, itemId: motive.id });
  const back = (await all()).companyItems[0];
  assert.equal(back.variant_id, null); assert.equal(back.outline, '共通の書き出し'); assert.equal(back.scored_count, 0);
  await assert.rejects(service.execute({ action: 'practice', itemId: motive.id, variantId: row.variant_id, revision: back.revision, day: day(), id: crypto.randomUUID(), rating: 'fluent' }), PracticeError);
  await service.execute({ action: 'variant', mode: 'open', companyId, itemId: motive.id });
  const reopened = (await all()).companyItems[0];
  assert.equal(reopened.variant_id, row.variant_id); assert.equal(reopened.scored_count, 2, 'reopening brings the same variant and its history back');
  assert.deepEqual(companyProgress((await all()).companyItems), { passed: 0, total: 1 });
});

test('a template converts to a company list, resolving questions in archived categories without unarchiving them', async t => {
  const { db, service, all, byCode } = await fixture(t);
  const ojt = await byCode('G02');
  db.raw.prepare('UPDATE practice_groups SET archived=1 WHERE id=?').run(ojt.group_id);
  const templateId = crypto.randomUUID();
  await service.execute({ action: 'template', mode: 'create', id: templateId, name: 'panasonic', source: 'A01\nSA05\nG02\nZ99' });
  const result = await service.execute({ action: 'convert_template', templateId, name: 'Panasonic' }) as { companyId: string; added: number; missing: string[]; hidden: { code: string; group: string }[] };
  assert.equal(result.added, 3); assert.deepEqual(result.missing, ['Z99']); assert.deepEqual(result.hidden, [{ code: 'G02', group: 'Panasonic｜OJT' }]);
  const data = await all();
  assert.deepEqual(data.companyItems.map(row => row.code), ['A01', 'SA05', 'G02']);
  assert.ok(data.companyItems.every(row => row.variant_id === null), 'converted rows keep the shared answer and its progress');
  assert.equal(data.companyItems[2].hidden, 1);
  assert.equal(data.groups.find(group => group.id === ojt.group_id)!.archived, 1, 'the archived category stays archived');
  assert.equal(data.templates[0].archived, 1);
  const g02 = data.companyItems[2];
  await service.execute({ action: 'practice', itemId: g02.id, revision: g02.revision, day: data.day, id: crypto.randomUUID(), rating: 'shaky' });
  assert.equal((await all()).companyItems[2].total_count, 1, 'a hidden question can be practised from the company list');
});

test('own questions go to the company category, and interviews join their company once', async t => {
  const { db, service, all, byCode } = await fixture(t);
  db.raw.prepare("INSERT INTO practice_interviews (id,company,stage,day,source,created_at,updated_at) VALUES ('i1',' IBM ','2次選考','2026-12-10',?,'x','x')").run(`Q${String((await byCode('A01')).question_number).padStart(4, '0')}`);
  db.raw.prepare("DELETE FROM practice_settings WHERE key='interview_companies'").run();
  let data = await all();
  assert.equal(data.companies.length, 1); assert.equal(data.companies[0].name, 'IBM');
  assert.equal(data.interviews[0].company_id, data.companies[0].id);
  assert.deepEqual(data.companyItems.map(row => row.code), ['A01']);
  await all();
  assert.equal((await all()).companies.length, 1);

  const ibm = data.companies[0].id;
  await service.execute({ action: 'company_question', companyId: ibm, prompt: 'IBM のどの事業に関心がありますか。', code: 'I01' });
  data = await all();
  const own = data.companyItems.find(row => row.code === 'I01')!;
  assert.equal(own.own, 1); assert.equal(own.variant_id, null);
  const group = data.groups.find(item => item.id === own.group_id)!;
  assert.equal(group.name, 'IBM｜专属'); assert.equal(data.companies[0].group_id, group.id);

  const created = await service.execute({ action: 'interview', mode: 'create', id: crypto.randomUUID(), companyId: ibm, stage: '最終', day: '2026-12-20' }) as { companyId: string };
  assert.equal(created.companyId, ibm);
  await service.execute({ action: 'company_items', mode: 'remove', companyId: ibm, itemIds: [own.id] });
  assert.equal((await all()).companyItems.some(row => row.id === own.id), false);
});
