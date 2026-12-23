import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { demoBlocked } from '../features/demo/gate.ts';
import { pageName, readDraft, toPin, toScreen, validPage } from '../features/demo/guestbook.ts';
import { addLetter, deleteLetter, listLetters, ownerRoute, visitorRoute, type GuestbookDatabase } from '../features/demo/guestbook-store.ts';
import { hiddenInDemo } from '../features/demo/pages.ts';
import { resetDemoDatabase, type DemoDatabase } from '../features/demo/reset.ts';

function database() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys=ON');
  const folder = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(folder).filter(name => name.endsWith('.sql')).sort()) raw.exec(readFileSync(new URL(file, folder), 'utf8'));
  const statement = (sql: string, values: SQLInputValue[] = []) => ({
    bind: (...next: SQLInputValue[]) => statement(sql, next),
    async first<T>() { return (raw.prepare(sql).get(...values) ?? null) as T | null; },
    async all<T>() { return { results: raw.prepare(sql).all(...values) as T[] }; },
    async run() { return { meta: { changes: Number(raw.prepare(sql).run(...values).changes) } }; },
  });
  const db = { prepare: (sql: string) => statement(sql), async batch(list: { run(): Promise<unknown> }[]) { for (const item of list) await item.run(); } };
  return { raw, db: db as unknown as GuestbookDatabase };
}
const draft = (message = 'こんにちは', extra = {}) => ({ page: '/console', x: .5, y: 200, name: '', message, ...extra });
const at = (minutes: number) => new Date(Date.parse('2026-12-22T03:00:00Z') + minutes * 60_000);

test('a letter is trimmed and cleaned; empty, long, linked, blocked and trapped ones are refused', () => {
  assert.deepEqual(readDraft(draft('  a\u202E\r\n\n\n\nb\u200B ', { name: ' Mio\n', y: 10.6, website: '' })), { page: '/console', x: .5, y: 11, name: 'Mio', message: 'a\n\nb' });
  for (const message of ['', ' \n\u200B', 'あ'.repeat(301), 'see https://x', 'www.example', 'buy at spam-shop.com now', 'ｅｘａｍｐｌｅ．ｃｏｍ', 'オンラインカジノ', '加微信聊']) assert.equal(readDraft(draft(message)), null, message);
  for (const message of ['😀'.repeat(300), 'Nice site.Thanks!', 'Node.js で作ったの？', '3.14 is pi', '楽しかった。またね']) assert.ok(readDraft(draft(message)), message);
  for (const extra of [{ name: 'x'.repeat(21) }, { name: 'spam.com' }, { website: 'x' }, { x: 2 }, { x: NaN }, { y: -1 }, { y: '5' }, { page: '//evil' }, { page: 'https://evil' }]) assert.equal(readDraft(draft('hi', extra)), null, JSON.stringify(extra));
  assert.equal(readDraft(null), null);
});

test('letters belong to pages the demo shows', () => {
  for (const page of ['/', '/console', '/console/eat/daily', '/#island-living']) assert.equal(validPage(page), true, page);
  for (const page of ['', 'console', '/console?x=1', '/console#a', '/a//b', '/../x', '/console/settings', '/console/guestbook']) assert.equal(validPage(page), false, page);
  assert.equal(pageName('/#island-living'), 'Living'); assert.equal(pageName('/unknown'), '/unknown');
});

test('a pin keeps its place across widths and scrolling, and stays on screen', () => {
  const wide = { left: 240, top: 0, width: 1200, height: 3000 };
  const pin = toPin({ x: 840, y: 700 }, { ...wide, top: -500 }, 64);
  assert.deepEqual(pin, { x: .5, y: 1200 });
  assert.deepEqual(toScreen(pin, wide, 1440), { left: 840, top: 1200 });
  assert.deepEqual(toScreen(pin, { left: 0, top: -1000, width: 375, height: 3000 }, 375), { left: 187.5, top: 200 });
  assert.deepEqual(toScreen(pin, { left: 0, top: 0, width: 375, height: 800 }, 375), { left: 187.5, top: 778 }); // A shorter page.
  assert.deepEqual(toScreen({ x: -.2, y: 0 }, { left: 0, top: 0, width: 375, height: 800 }, 375), { left: 22, top: 22 }); // Left on the sidebar, which phones hide.
  assert.equal(toPin({ x: 300, y: 10 }, wide, 64).y, 64);
});

test('one visitor sends at most five letters in ten minutes, and never the same one twice', async () => {
  const { db } = database();
  assert.ok(await addLetter(db, draft('0'), 'a', at(0)));
  assert.equal(await addLetter(db, draft('0'), 'a', at(1)), null);
  assert.ok(await addLetter(db, draft('0'), 'b', at(1)));
  for (const message of ['1', '2', '3', '4']) assert.ok(await addLetter(db, draft(message), 'a', at(2)), message);
  assert.equal(await addLetter(db, draft('5'), 'a', at(3)), null);
  assert.ok(await addLetter(db, draft('5'), 'b', at(3)));
  assert.ok(await addLetter(db, draft('5'), 'a', at(11)));
});

test('deleting a letter does not free a place in the limit', async () => {
  const { db } = database();
  for (let index = 0; index < 5; index++) {
    const saved = await addLetter(db, draft(String(index)), 'a', at(0));
    assert.equal(await deleteLetter(db, saved!.letter.id, saved!.deleteKey), true);
  }
  assert.deepEqual(await listLetters(db), []);
  assert.equal(await addLetter(db, draft('6'), 'a', at(1)), null);
});

test('the whole site stops at 200 letters a day', async () => {
  const { db } = database();
  for (let index = 0; index < 200; index++) assert.ok(await addLetter(db, draft(), `visitor-${index}`, at(0)));
  assert.equal(await addLetter(db, draft(), 'late', at(60)), null);
  assert.ok(await addLetter(db, draft(), 'late', at(24 * 60 + 1)));
});

test('a visitor deletes only with the key of that letter; the text is gone and nothing stored reveals the key or address', async () => {
  const { db, raw } = database();
  const first = await addLetter(db, draft('secret words'), '203.0.113.9', at(0)), second = await addLetter(db, draft('other'), '203.0.113.9', at(1));
  assert.deepEqual((await listLetters(db)).map(letter => letter.message), ['other', 'secret words']);
  assert.deepEqual(Object.keys((await listLetters(db))[0]), ['id', 'page', 'x', 'y', 'name', 'message', 'created_at']);
  const stored = JSON.stringify(raw.prepare('SELECT * FROM demo_guestbook').all());
  assert.ok(!stored.includes(first!.deleteKey) && !stored.includes('203.0.113.9'));
  assert.equal(await deleteLetter(db, first!.letter.id, second!.deleteKey), false);
  assert.equal(await deleteLetter(db, first!.letter.id, first!.deleteKey), true);
  assert.equal(await deleteLetter(db, first!.letter.id, first!.deleteKey), false);
  assert.ok(!JSON.stringify(raw.prepare('SELECT * FROM demo_guestbook').all()).includes('secret words'));
});

test('the daily reset keeps the letters but changes the salt', async () => {
  const { db, raw } = database();
  await resetDemoDatabase(db as unknown as DemoDatabase, at(0));
  await addLetter(db, draft(), 'a', at(0));
  const salt = () => (raw.prepare('SELECT salt FROM demo_guestbook_salt').get() as { salt: string } | undefined)?.salt;
  const before = salt();
  await resetDemoDatabase(db as unknown as DemoDatabase, at(60));
  assert.equal(salt(), undefined);
  assert.equal((await listLetters(db)).length, 1);
  await addLetter(db, draft('b'), 'a', at(61));
  assert.ok(before && salt() && salt() !== before);
});

const origin = 'https://demo.test';
const send = (path: string, method: string, body?: unknown, from = origin) => new Request(origin + path, { method, headers: { origin: from, 'CF-Connecting-IP': '203.0.113.1' }, ...(body ? { body: JSON.stringify(body) } : {}) });

test('visitors write and delete on the demo Worker only, from its own pages', async () => {
  const { db } = database(), env = { WEAVE_DEMO: 'true', PUSH_SUBSCRIPTIONS_DB: db }, path = '/api/demo/guestbook';
  assert.equal((await visitorRoute(send(path, 'GET'), { PUSH_SUBSCRIPTIONS_DB: db })).status, 404);
  assert.equal((await visitorRoute(send(path, 'POST', draft(), 'https://other.test'), env)).status, 403);
  assert.equal((await visitorRoute(send(path, 'POST', draft('x'.repeat(6000))), env)).status, 422);
  const refused = await visitorRoute(send(path, 'POST', draft('http://spam')), env);
  assert.equal(refused.status, 422); assert.deepEqual(await refused.json(), { error: '这条留言无法寄出。' });
  const created = await visitorRoute(send(path, 'POST', draft()), env);
  assert.equal(created.status, 201);
  const { letter, deleteKey } = await created.json();
  assert.deepEqual((await (await visitorRoute(send(path, 'GET'), env)).json()).letters, [letter]);
  assert.equal((await visitorRoute(send(path, 'DELETE', { id: letter.id }), env)).status, 404);
  assert.equal((await visitorRoute(send(path, 'DELETE', { id: letter.id, deleteKey }), env)).status, 200);
});

test('the owner reviews letters on production; the demo keeps that closed', async () => {
  const { db } = database(), path = '/api/internal/guestbook', env = { DEMO_GUESTBOOK_DB: db };
  const saved = await addLetter(db, draft(), 'a');
  assert.equal((await ownerRoute(send(path, 'GET'), { WEAVE_DEMO: 'true', ...env })).status, 404);
  assert.equal((await ownerRoute(send(path, 'GET'), {})).status, 503);
  assert.equal((await (await ownerRoute(send(path, 'GET'), env)).json()).letters.length, 1);
  assert.equal((await ownerRoute(send(path, 'DELETE', { id: saved!.letter.id }, 'https://other.test'), env)).status, 403);
  assert.equal((await ownerRoute(send(path, 'DELETE', { id: saved!.letter.id }), env)).status, 200);
  assert.equal((await ownerRoute(send(path, 'DELETE', { id: saved!.letter.id }), env)).status, 404);
  assert.equal(demoBlocked('GET', path), true); assert.equal(hiddenInDemo('/console/guestbook'), true);
  assert.equal(demoBlocked('POST', '/api/demo/guestbook'), false);
});
