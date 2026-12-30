import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { DEMO_BUSY_MESSAGE, DEMO_DISABLED_MESSAGE, demoBlocked, demoGate, demoRateLimit, isDemoWorker } from '../features/demo/gate.ts';
import { hiddenInDemo } from '../features/demo/pages.ts';
import { canResetDemo, ensureDemoDatabase, isDemoDatabase, resetDemoDatabase, type DemoDatabase } from '../features/demo/reset.ts';
import { DEMO_MARKER, demoGroups, demoSeedStatements, demoTables } from '../features/demo/seed.ts';
import { demoEvaluation } from '../features/demo/evaluation.ts';
import { placeHint, tourSteps } from '../features/demo/tour.ts';
import { PracticeService, type PracticeDatabase } from '../features/practice/service.ts';
import { RecipeService } from '../features/recipes/services/recipe-service.ts';
import { languages, messages, translate, translateFor } from '../shared/i18n/messages.ts';
import { demoMessages } from '../shared/i18n/messages-demo.ts';
import { suggestedTypes, withSuggestedTypes } from '../features/practice/question-types.ts';
import { importInstructions } from '../features/practice/import-format.ts';
import { exportMarkdown } from '../features/practice/export.ts';
import { displayName } from '../features/practice/domain.ts';
import { japanese } from '../shared/i18n/messages-ja.ts';

const page = (path: string, init: RequestInit = {}) => new Request(`https://demo.test${path}`, { ...init, headers: { accept: 'text/html', ...(init.headers ?? {}) } });

test('only the Worker configured as the demo skips sign-in', () => {
  assert.equal(isDemoWorker({ WEAVE_DEMO: 'true' }), true);
  for (const value of [undefined, '', 'false', '1']) assert.equal(isDemoWorker({ WEAVE_DEMO: value }), false, String(value));
});

test('anyone with the link reaches the demo without signing in', () => {
  for (const path of ['/', '/console', '/console/practice?tab=today', '/api/internal/practice']) assert.equal(demoGate(page(path)), null, path);
  assert.equal(demoGate(page('/api/internal/practice', { method: 'POST' })), null);
});

test('visitors cannot reach push, MCP, live AI or hidden pages', async () => {
  for (const path of ['/api/push/subscriptions', '/api/internal/notifications/test', '/api/internal/morning-brief/regenerate', '/api/internal/recipes/daily/push', '/api/internal/moments', '/api/internal/collection/images/x', '/mcp/collection-upload/x', '/api/internal/moments/transcribe', '/mcp']) {
    const response = demoGate(page(path, { method: 'POST' }));
    assert.equal(response?.status, 403, path); assert.deepEqual(await response!.json(), { error: DEMO_DISABLED_MESSAGE });
  }
  assert.equal(demoGate(page('/api/notification-preferences', { method: 'PUT' }))?.status, 403);
  assert.equal(demoGate(page('/api/notification-preferences')), null);
  for (const path of ['/morning-brief', '/console/notifications', '/console/settings', '/console/moments', '/console/collection/C0001']) {
    const response = demoGate(page(path));
    assert.equal(response?.status, 303, path); assert.equal(new URL(response!.headers.get('location')!).pathname, '/console');
  }
  assert.equal(demoGate(page('/api/internal/moments'))?.status, 403);
  assert.equal(demoBlocked('GET', '/api/pushy'), false);
  assert.equal(hiddenInDemo('/console/practice'), false); assert.equal(hiddenInDemo('/morning-brief?x=1'), true);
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
  assert.ok(dashboard.interviews.every(interview => interview.note.startsWith('※架空の大会です')));
  // Saved code lists are turned into Q-numbers on the first read, as on the real site.
  assert.ok(dashboard.plans.every(plan => !/\b[A-F]0\d\b/u.test(plan.source)));

  const recipes = new RecipeService(db as never);
  assert.ok((await recipes.listRecipes()).length >= 4);
  for (const date of ['2026-12-14', '2026-12-15']) assert.ok((await recipes.daily(date))?.candidates.every(item => item.markdown), `${date} has cooking steps`);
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
  assert.equal(translate('zh-CN', 'Eat'), '吃什么'); assert.equal(translate('en', '界面语言'), 'Interface language');
});

// Words that would show the demo is an interview / job-hunting tool, in Chinese, Japanese and English.
const jobHuntWords = /面试|企业|公司|求职|就活|逆质问|志望|岗位|投递|质询|压力|选考|笔试|网测|面接|企業|就職|逆質問|選考|職種|エントリー|圧迫|自己PR|ガクチカ|内定|御社|貴社|Webテスト|\bES\b|\bSPI\b|interview|compan(y|ies)|job hunt|recruit|employer|résumé|aptitude|career/iu;

test('demo wording never mentions interviews or job hunting, in any interface language', () => {
  const leaks = Object.keys(messages).flatMap(key => languages.map(language => [language, key, translateFor(true, language, key)] as const))
    .filter(([, , text]) => jobHuntWords.test(text)).map(([language, key, text]) => `${language} ${key} → ${text}`);
  assert.deepEqual(leaks, []);
  const placeholders = (text: string) => (text.match(/\{\d+\}/gu) ?? []).sort().join();
  for (const [key, override] of Object.entries(demoMessages)) {
    assert.ok(key in messages, `unknown key ${key}`);
    for (const language of languages) assert.equal(placeholders(override[language]), placeholders(key), `${language} ${key}`);
  }
  // English source strings reach the demo wording through their Chinese key; the personal site keeps its own.
  assert.equal(translateFor(true, 'ja', 'Interview practice'), '雑学クイズ');
  assert.equal(translateFor(false, 'ja', '面试练习'), '面接練習');
  assert.equal(translateFor(false, 'en', '企业'), 'Companies');
  assert.equal(translate('ja', '面试练习'), '面接練習'); // Tests run without the demo build flag.
});

test('demo seed, sample review and export contain no interview or job-hunting content', async () => {
  const seeded = demoSeedStatements(clock).flatMap(statement => statement.values).filter((value): value is string => typeof value === 'string');
  assert.deepEqual(seeded.filter(value => jobHuntWords.test(value)), []);
  assert.doesNotMatch(JSON.stringify(demoEvaluation({ prompt: 'タコの心臓はいくつありますか。', outline: '答え：3つ', script: '' })), jobHuntWords);

  const db = new MigratedDatabase();
  await resetDemoDatabase(db as unknown as DemoDatabase, clock);
  const practice = new PracticeService(db as unknown as PracticeDatabase, () => clock);
  const dashboard = await practice.dashboard();
  // Each tournament on the schedule becomes a list of its own, as interviews do on the real site.
  assert.equal(dashboard.companies.length, 3);
  assert.ok(dashboard.companyItems.length > 0);
  const snapshot = await practice.exportSnapshot();
  for (const language of ['ja', 'zh-CN'] as const) assert.doesNotMatch(exportMarkdown(snapshot, language, true), jobHuntWords, language);
});

test('names the app gives company banks and categories follow the interface language', () => {
  const ja = (message: string) => translateFor(false, 'ja', message), demoJa = (message: string) => translateFor(true, 'ja', message);
  assert.equal(displayName('企业专用题库', ja), '企業専用の質問セット');
  assert.equal(displayName('企业专用题库', demoJa), '大会専用の質問セット');
  assert.equal(displayName('ほしぞらクイズカップ｜专属', demoJa), 'ほしぞらクイズカップ｜大会専用');
  assert.equal(displayName('Acme｜专属', (message: string) => translateFor(false, 'en', message)), 'Acme｜Own');
  assert.equal(displayName('Acme｜专属', (message: string) => translateFor(false, 'zh-CN', message)), 'Acme｜专属');
  assert.equal(displayName('宇宙', demoJa), '宇宙');
});

test('the demo suggests quiz styles; the personal site keeps its stored question types', () => {
  const ja = (message: string) => translateFor(true, 'ja', message);
  assert.deepEqual(suggestedTypes(ja, true), ['一問一答', '選択問題', 'ひっかけ問題', '推理・連想']);
  assert.ok(withSuggestedTypes(importInstructions, ja, true).includes('TYPE: 一問一答'));
  assert.doesNotMatch(withSuggestedTypes(importInstructions, ja, true), jobHuntWords);
  assert.deepEqual(suggestedTypes(message => translateFor(false, 'ja', message), false)[0], '经历行动型');
  assert.equal(withSuggestedTypes(importInstructions, ja, false), importInstructions);
});

test('one address sending too many requests is slowed down; writes have their own lower limit', async () => {
  const limiter = (max: number) => { const seen = new Map<string, number>(); return { seen, limit: async ({ key }: { key: string }) => { seen.set(key, (seen.get(key) ?? 0) + 1); return { success: seen.get(key)! <= max }; } }; };
  const env = { WEAVE_DEMO: 'true', DEMO_REQUEST_LIMIT: limiter(3), DEMO_WRITE_LIMIT: limiter(1) };
  const from = (ip: string, method = 'GET') => demoRateLimit(page('/api/internal/practice', { method, headers: { 'CF-Connecting-IP': ip } }), env);
  assert.equal(await from('203.0.113.1', 'POST'), null);
  const busy = await from('203.0.113.1', 'POST');
  assert.equal(busy?.status, 429);
  assert.deepEqual(await busy?.json(), { error: DEMO_BUSY_MESSAGE });
  assert.equal(await from('203.0.113.1'), null); // Reading still works after too many writes.
  assert.equal((await from('203.0.113.1'))?.status, 429);
  assert.equal(await from('203.0.113.2'), null); // Other visitors are not affected.
  await from('2001:db8:1:2:aaaa::1'); await from('2001:db8:1:2:bbbb::1');
  assert.equal(env.DEMO_REQUEST_LIMIT.seen.get('2001:db8:1:2'), 2);
  assert.equal(await demoRateLimit(page('/'), { WEAVE_DEMO: 'true' }), null); // Runs without the bindings too.
});

test('the tour hint sits beside its target, or above or below it, and stays on screen', () => {
  const hint = { width: 280, height: 90 }, phone = { width: 375, height: 812 };
  const box = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height });
  assert.deepEqual(placeHint(box(100, 400, 40, 20), hint, { width: 1440, height: 900 }), { left: 156, top: 365 });
  assert.deepEqual(placeHint(box(250, 760, 40, 20), hint, phone), { left: 83, top: 654 });
  assert.deepEqual(placeHint(box(320, 80, 40, 36), hint, phone), { left: 83, top: 132 });
});

test('every tour step is translated', () => {
  for (const step of tourSteps) for (const language of ['en', 'ja'] as const) assert.notEqual(translateFor(true, language, step.text, 'X'), step.text, `${language} ${step.id}`);
});
