import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { DEMO_COOKIE, DEMO_DISABLED_MESSAGE, demoBlocked, demoGate, safeNext, sessionToken } from '../features/demo/gate.ts';
import { hiddenInDemo } from '../features/demo/pages.ts';
import { canResetDemo, ensureDemoDatabase, isDemoDatabase, resetDemoDatabase, type DemoDatabase } from '../features/demo/reset.ts';
import { DEMO_MARKER, demoGroups, demoTables } from '../features/demo/seed.ts';
import { demoEvaluation } from '../features/demo/evaluation.ts';
import { PracticeService, type PracticeDatabase } from '../features/practice/service.ts';
import { RecipeService } from '../features/recipes/services/recipe-service.ts';
import { messages, translate } from '../shared/i18n/messages.ts';
import { japanese } from '../shared/i18n/messages-ja.ts';

const code = 'demo-code-2026';
const env = { WEAVE_DEMO: 'true', DEMO_ACCESS_CODE: code };
const now = 1_800_000_000;
const page = (path: string, init: RequestInit = {}) => new Request(`https://demo.test${path}`, { ...init, headers: { accept: 'text/html', ...(init.headers ?? {}) } });
const signedIn = async (path: string, init: RequestInit = {}) => page(path, { ...init, headers: { cookie: `${DEMO_COOKIE}=${await sessionToken(code, now)}`, ...(init.headers ?? {}) } });

test('demo gate fails closed without a usable access code', async () => {
  for (const missing of [undefined, '', 'short']) {
    const response = await demoGate(page('/'), { WEAVE_DEMO: 'true', DEMO_ACCESS_CODE: missing }, now);
    assert.equal(response?.status, 503);
  }
});

test('demo gate shows the entry page, rejects a wrong code and signs in with the right one', async () => {
  const entry = await demoGate(page('/console/practice'), env, now);
  assert.equal(entry?.status, 401);
  const html = await entry!.text();
  assert.match(html, /デモ環境/u); assert.match(html, /name="next" value="\/console\/practice"/u); assert.doesNotMatch(html, new RegExp(code));
  const api = await demoGate(new Request('https://demo.test/api/internal/practice'), env, now);
  assert.equal(api?.status, 401); assert.equal(api?.headers.get('content-type')?.includes('json'), true);

  const form = (value: string, next = '/console/practice') => { const body = new FormData(); body.set('code', value); body.set('next', next); return body; };
  const wrong = await demoGate(new Request('https://demo.test/demo/enter', { method: 'POST', body: form('wrong-code-0000') }), env, now);
  assert.equal(wrong?.status, 401); assert.equal(wrong?.headers.get('set-cookie'), null);

  const right = await demoGate(new Request('https://demo.test/demo/enter', { method: 'POST', body: form(` ${code} `, 'https://evil.test/x') }), env, now);
  assert.equal(right?.status, 303); assert.equal(right?.headers.get('location'), '/');
  const cookie = right!.headers.get('set-cookie')!;
  assert.match(cookie, /^weave_demo=/u); assert.match(cookie, /HttpOnly/u); assert.match(cookie, /SameSite=Lax/u); assert.match(cookie, /Secure/u);
  const token = cookie.split(';')[0].slice(`${DEMO_COOKIE}=`.length);
  assert.equal(await demoGate(page('/console', { headers: { cookie: `${DEMO_COOKIE}=${token}` } }), env, now + 60), null);
  // Sessions expire, and changing the code signs everyone out.
  assert.equal((await demoGate(page('/console', { headers: { cookie: `${DEMO_COOKIE}=${token}` } }), env, now + 8 * 24 * 3600))?.status, 401);
  assert.equal((await demoGate(page('/console', { headers: { cookie: `${DEMO_COOKIE}=${token}` } }), { ...env, DEMO_ACCESS_CODE: 'another-code-1' }, now))?.status, 401);
  assert.equal((await demoGate(page('/console', { headers: { cookie: `${DEMO_COOKIE}=x.y` } }), env, now))?.status, 401);
});

test('a shareable code link signs in and drops the code from the address', async () => {
  const response = await demoGate(page(`/console/practice?code=${code}&tab=today`), env, now);
  assert.equal(response?.status, 303); assert.equal(response?.headers.get('location'), '/console/practice?tab=today');
  assert.ok(response?.headers.get('set-cookie'));
  assert.equal((await demoGate(page('/?code=nope-nope-nope'), env, now))?.status, 401);
});

test('signed-in visitors cannot reach push, MCP, live AI or hidden pages', async () => {
  for (const path of ['/api/push/subscriptions', '/api/internal/notifications/test', '/api/internal/morning-brief/regenerate', '/api/internal/recipes/daily/push', '/mcp']) {
    const response = await demoGate(await signedIn(path, { method: 'POST' }), env, now);
    assert.equal(response?.status, 403, path); assert.deepEqual(await response!.json(), { error: DEMO_DISABLED_MESSAGE });
  }
  assert.equal((await demoGate(await signedIn('/api/notification-preferences', { method: 'PUT' }), env, now))?.status, 403);
  assert.equal(await demoGate(await signedIn('/api/notification-preferences'), env, now), null);
  for (const path of ['/morning-brief', '/console/notifications', '/console/settings']) {
    const response = await demoGate(await signedIn(path), env, now);
    assert.equal(response?.status, 303, path); assert.equal(new URL(response!.headers.get('location')!).pathname, '/console');
  }
  assert.equal(await demoGate(await signedIn('/api/internal/practice', { method: 'POST' }), env, now), null);
  assert.equal(demoBlocked('GET', '/api/pushy'), false);
  assert.equal(hiddenInDemo('/console/practice'), false); assert.equal(hiddenInDemo('/morning-brief?x=1'), true);
});

test('safeNext keeps visitors on the demo site', () => {
  assert.equal(safeNext('/console?tab=1'), '/console?tab=1');
  for (const value of ['https://evil.test', '//evil.test', '/\\evil.test', 'console', null, 42, '/demo/enter']) assert.equal(safeNext(value), '/', String(value));
});

// node:sqlite with every real migration, behind the small D1 surface the services use.
class SqlStatement {
  db: DatabaseSync; query: string; values: SQLInputValue[];
  constructor(db: DatabaseSync, query: string, values: SQLInputValue[] = []) { this.db = db; this.query = query; this.values = values; }
  bind(...values: unknown[]) { return new SqlStatement(this.db, this.query, values as SQLInputValue[]); }
  first<T>(): Promise<T | null> { return Promise.resolve((this.db.prepare(this.query).get(...this.values) ?? null) as T | null); }
  all<T>(): Promise<{ results: T[] }> { return Promise.resolve({ results: this.db.prepare(this.query).all(...this.values) as T[] }); }
  rawRun() { return { meta: { changes: Number(this.db.prepare(this.query).run(...this.values).changes) } }; }
  run() { return Promise.resolve(this.rawRun()); }
}
class MigratedDatabase {
  raw = new DatabaseSync(':memory:');
  constructor() {
    this.raw.exec('PRAGMA foreign_keys=ON');
    const folder = new URL('../migrations/', import.meta.url);
    for (const file of readdirSync(folder).filter(name => name.endsWith('.sql')).sort()) this.raw.exec(readFileSync(new URL(file, folder), 'utf8'));
  }
  prepare(sql: string) { return new SqlStatement(this.raw, sql); }
  async batch(statements: SqlStatement[]) {
    this.raw.exec('BEGIN');
    try { const result = statements.map(statement => statement.rawRun()); this.raw.exec('COMMIT'); return result; }
    catch (error) { this.raw.exec('ROLLBACK'); throw error; }
  }
}
const clock = new Date('2026-12-14T03:30:00Z'); // 12:30 JST
const count = (db: MigratedDatabase, table: string) => Number((db.raw.prepare(`SELECT COUNT(*) n FROM ${table}`).get() as { n: number }).n);

test('demo seed fills every feature with fictional data that the real services can read', async () => {
  const db = new MigratedDatabase();
  for (const table of demoTables) count(db, table); // Every table the reset clears exists in the migrations.
  await resetDemoDatabase(db as unknown as DemoDatabase, clock);
  assert.equal(await isDemoDatabase(db as unknown as DemoDatabase), true);

  const practice = new PracticeService(db as unknown as PracticeDatabase, () => clock);
  const dashboard = await practice.dashboard();
  const total = demoGroups.reduce((sum, group) => sum + group.items.length, 0);
  assert.equal(dashboard.items.length, total); assert.equal(dashboard.groups.length, demoGroups.length);
  assert.deepEqual(dashboard.items.map(item => item.question_number).sort((a, b) => a - b), Array.from({ length: total }, (_, index) => index + 1));
  assert.ok(dashboard.items.some(item => item.scored_count > 0)); assert.ok(dashboard.items.some(item => item.today_count > 0));
  assert.equal(dashboard.day, '2026-12-14');
  assert.ok(dashboard.plans.some(plan => plan.day === dashboard.day));
  assert.equal(dashboard.interviews.length, 3);
  assert.ok(dashboard.interviews.every(interview => interview.note.startsWith('※架空の企業です')));
  // Saved code lists are turned into Q-numbers on the first read, as on the real site.
  assert.ok(dashboard.plans.every(plan => !/\b[A-F]0\d\b/u.test(plan.source)));

  const recipes = new RecipeService(db as never);
  assert.ok((await recipes.listRecipes()).length >= 4);
  assert.ok(await recipes.daily('2026-12-14'));
  // StudyService uses syntax that node's type stripping cannot load, so check its tables directly.
  assert.ok(count(db, 'study_items') >= 6); assert.ok(count(db, 'study_suggestions') >= 4);
  const preferences = db.raw.prepare('SELECT activity, enabled FROM notification_preferences ORDER BY activity').all() as { activity: string; enabled: number }[];
  assert.ok(preferences.length >= 2 && preferences.every(row => row.enabled === 0));

  // A second reset restores the same state, for example after visitors changed things.
  db.raw.prepare("UPDATE practice_items SET prompt='changed by a visitor'").run();
  await resetDemoDatabase(db as unknown as DemoDatabase, clock);
  const again = await new PracticeService(db as unknown as PracticeDatabase, () => clock).dashboard();
  assert.equal(again.items.length, total); assert.ok(again.items.every(item => item.prompt !== 'changed by a visitor'));
  assert.equal(Math.max(...again.items.map(item => item.question_number)), total);
});

test('the reset never touches a database with real data', async () => {
  const db = new MigratedDatabase();
  db.raw.prepare("INSERT INTO practice_sets (id, name, created_at) VALUES ('real', 'My questions', '2026-01-01')").run();
  assert.equal(await canResetDemo(db as unknown as DemoDatabase), false);
  await assert.rejects(resetDemoDatabase(db as unknown as DemoDatabase, clock), /Refusing to reset/u);
  assert.equal(await ensureDemoDatabase(db as unknown as DemoDatabase, clock), false);
  assert.equal(count(db, 'practice_sets'), 1);
  assert.equal(db.raw.prepare('SELECT 1 FROM practice_settings WHERE key=?').get(DEMO_MARKER), undefined);
});

test('demo evaluation is a clearly marked sample built from the question', () => {
  const result = demoEvaluation({ prompt: '自己紹介をしてください。', outline: '名前\n強み\n志望理由', script: '' });
  assert.equal(result.score, 78);
  assert.match(JSON.stringify(result), /サンプル/u);
});

test('every interface message has a Japanese translation with the same placeholders', () => {
  const placeholders = (text: string) => (text.match(/\{\d+\}/gu) ?? []).sort().join();
  const missing = Object.keys(messages).filter(key => !japanese[key]);
  assert.deepEqual(missing, []);
  for (const [key, value] of Object.entries(japanese)) {
    assert.ok(key in messages, `unknown key ${key}`);
    assert.equal(placeholders(value), placeholders(key), key);
  }
  assert.equal(translate('ja', '演示环境'), 'デモ環境');
  // English source strings reach Japanese through their Chinese key.
  assert.equal(translate('ja', messages['演示环境中无法使用此功能。']), japanese['演示环境中无法使用此功能。']);
  assert.equal(translate('ja', '{0} documents', 3), '3 件のドキュメント');
  assert.equal(translate('zh-CN', 'Eat'), 'Eat'); assert.equal(translate('en', '界面语言'), 'Interface language');
});
