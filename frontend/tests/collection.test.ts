import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { fuse, groupTags, imageType, itemCode, itemNumber, rankByWords, searchWords, subtree, tagList, trail, urlKey, type Folder, type Searchable } from '../features/collection/domain.ts';
import { isPublicAddress, previewLink, readPage, readText } from '../features/collection/link-preview.ts';
import { createOrganizer, parseFiling, type Filing, type Material } from '../features/collection/organize.ts';
import { createSearchIndex } from '../features/collection/search-index.ts';
import { CollectionService, type ImageStore } from '../features/collection/service.ts';
import { handleMcpRequest } from '../features/mcp/http.ts';
import { PracticeError } from '../features/practice/domain.ts';
import type { PracticeDatabase, Statement } from '../features/practice/service.ts';

class SqlStatement implements Statement {
  db: DatabaseSync; query: string; values: SQLInputValue[];
  constructor(db: DatabaseSync, query: string, values: SQLInputValue[] = []) { this.db = db; this.query = query; this.values = values; }
  bind(...values: unknown[]) { return new SqlStatement(this.db, this.query, values as SQLInputValue[]); }
  first<T>(): Promise<T | null> { return Promise.resolve((this.db.prepare(this.query).get(...this.values) ?? null) as T | null); }
  all<T>(): Promise<{ results: T[] }> { return Promise.resolve({ results: this.db.prepare(this.query).all(...this.values) as T[] }); }
  run() { return Promise.resolve({ meta: { changes: Number(this.db.prepare(this.query).run(...this.values).changes) } }); }
}
class TestDatabase implements PracticeDatabase {
  raw = new DatabaseSync(':memory:');
  constructor() { for (const name of ['0023_mcp_oauth', '0030_collection', '0031_collection_tag_kinds']) this.raw.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8')); }
  prepare(sql: string) { return new SqlStatement(this.raw, sql); }
  /** All or nothing, as D1 does it. Like D1, it also hands back the rows of RETURNING. */
  async batch(statements: Statement[]) {
    this.raw.exec('BEGIN');
    try { const results = []; for (const statement of statements) results.push((statement as SqlStatement).query.includes('RETURNING') ? { meta: { changes: 0 }, ...await statement.all() } : await statement.run()); this.raw.exec('COMMIT'); return results; } catch (error) { this.raw.exec('ROLLBACK'); throw error; }
  }
}
/** Stands in for Workers AI: each group of words is one direction, so texts about the same thing point the same way. */
const meanings = [/猫|cat/u, /灯|暖|light|cozy/u, /房|屋|house/u, /代码|code/u, /烟花|firework/u, /湖|钓鱼/u];
const direction = (text: string) => { const vector = meanings.map(meaning => meaning.test(text) ? 1 : 0); const size = Math.hypot(...vector) || 1; return vector.map(value => value / size); };
class Vectors {
  rows = new Map<string, { id: string; values: number[]; metadata: Record<string, unknown> }>(); down = false;
  async upsert(rows: { id: string; values: number[]; metadata: Record<string, unknown> }[]) { if (this.down) throw new Error('down'); for (const row of rows) this.rows.set(row.id, row); }
  async deleteByIds(ids: string[]) { if (this.down) throw new Error('down'); for (const id of ids) this.rows.delete(id); }
  async query(vector: number[], { topK }: { topK: number }) {
    if (this.down) throw new Error('down');
    return { matches: [...this.rows.values()].map(row => ({ ...row, score: row.values.reduce((sum, value, index) => sum + value * vector[index], 0) })).sort((a, b) => b.score - a.score).slice(0, topK) };
  }
}
class Bucket implements ImageStore {
  files = new Map<string, Uint8Array>();
  async put(key: string, value: Uint8Array) { this.files.set(key, value); }
  async get(key: string) { const file = this.files.get(key); return file ? { body: new Blob([file as Uint8Array<ArrayBuffer>]).stream() } : null; }
  async delete(key: string) { this.files.delete(key); }
}
const clock = () => new Date('2026-12-30T16:00:00Z'); // 01:00 on 31 December in Japan
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2, 3]);
const make = (time = clock) => {
  const db = new TestDatabase(), vectors = new Vectors(), bucket = new Bucket(), env = { AI: { run: async (_model: string, input: { text: string[] }) => ({ data: input.text.map(direction) }) }, COLLECTION_VECTORS: vectors };
  return { db, vectors, bucket, env: { ...env, PUSH_SUBSCRIPTIONS_DB: db, COLLECTION_IMAGES: bucket }, service: new CollectionService(db, createSearchIndex(env), bucket, time) };
};
const status = (code: number) => (error: unknown) => error instanceof PracticeError && error.status === code;
const quiet = async <T>(work: () => Promise<T>) => { const log = console.error; console.error = () => {}; try { return await work(); } finally { console.error = log; } };

test('codes are read with or without the letter and the zeros', () => {
  assert.equal(itemCode(10), 'C0010'); assert.equal(itemCode(12345), 'C12345');
  for (const value of ['C0010', 'c10', '10', 10]) assert.equal(itemNumber(value), 10);
  for (const value of ['', 'C0', 'Q0010', '1.5', null, -1]) assert.throws(() => itemNumber(value), PracticeError);
});

test('copies of one link give one key, other pages do not', () => {
  const key = urlKey('https://github.com/a/b');
  for (const same of ['http://www.github.com/a/b/', 'https://GitHub.com/a/b?utm_source=x#readme', 'https://github.com/a/b?fbclid=1']) assert.equal(urlKey(same), key, same);
  for (const other of ['https://github.com/a/B', 'https://github.com/a/b?tab=wiki', 'https://github.com/a/b/#/page']) assert.notEqual(urlKey(other), key, other);
  assert.equal(urlKey(''), ''); assert.throws(() => urlKey('javascript:alert(1)'), PracticeError);
});

test('folder paths survive a missing parent and a loop', () => {
  const folder = (id: string, parent_id: string | null): Folder => ({ id, parent_id, name: id, note: '', position: 0, archived: 0, revision: 0 });
  const folders = [folder('a', null), folder('b', 'a'), folder('c', 'b'), folder('x', 'y'), folder('y', 'x'), folder('lost', 'gone')];
  assert.deepEqual(trail(folders, 'c').map(entry => entry.id), ['a', 'b', 'c']);
  assert.deepEqual([...subtree(folders, 'a')].sort(), ['a', 'b', 'c']);
  assert.equal(trail(folders, 'x').length, 2); assert.deepEqual(trail(folders, 'lost').map(entry => entry.id), ['lost']);
});

test('tags are tidied and kept once', () => {
  assert.deepEqual(tagList([' 像素 ', 'Pixel  Art', 'pixel art']), ['像素', 'Pixel Art']); assert.throws(() => tagList(['']), PracticeError);
});

test('words: two-character Chinese words are found, loose pairs alone are not enough', () => {
  assert.deepEqual(searchWords('暖色的房子').pairs, ['暖色', '房子']);
  const row = (number: number, title: string, tags = ''): Searchable => ({ number, title, tags, folder_id: null, summary: '', picture: '', liked: '', url: '', origin: '', path: '' });
  const rows = [row(1, '像素钓鱼游戏'), row(2, '雪夜山屋', '暖光 房子'), row(3, 'Anime Pilot')];
  assert.deepEqual(rankByWords(rows, '像素').map(found => found.number), [1]);
  assert.deepEqual(rankByWords(rows, 'anime').map(found => found.number), [3]);
  assert.deepEqual(rankByWords(rows, '暖色灯光的房子').map(found => [found.number, found.words]), []);
  assert.deepEqual(rankByWords(rows, '暖光房子').map(found => [found.number, found.words]), [[2, ['暖光', '房子']]]);
  assert.deepEqual(rankByWords(rows, '%_'), []);
});

test('an item in both lists comes first, and a folder moves items up without hiding others', () => {
  assert.deepEqual(fuse([[1, 2], [2, 3]]), [2, 1, 3]);
  assert.deepEqual(fuse([[1, 2, 3]], new Set([3])), [3, 1, 2]);
});

test('picture types come from the file', () => {
  assert.equal(imageType(png), 'image/png'); assert.equal(imageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(imageType(new TextEncoder().encode('RIFF1234WEBP')), 'image/webp');
  assert.throws(() => imageType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')), status(415));
});

test('adding: the same request twice keeps one item, and one link is kept once', async () => {
  const { service } = make();
  const item = await service.add({ id: 'a', title: ' Anime Pilot ', url: 'https://github.com/a/b', tags: ['3D', '角色'] }, 'ai');
  assert.deepEqual([item.number, item.title, item.collected_on, item.source, item.tags, item.folder_id, item.revision], [1, 'Anime Pilot', '2026-12-31', 'ai', ['3D', '角色'], null, 0]);
  assert.equal((await service.add({ id: 'a', title: 'again' })).title, 'Anime Pilot');
  await assert.rejects(service.add({ id: 'b', title: 'copy', url: 'http://www.github.com/a/b/' }), status(409));
  assert.equal(await service.sameLink('https://github.com/a/b?utm_source=x'), 1);
  // Items without a link do not count as copies of each other.
  await service.add({ id: 'c', title: '一' }); await service.add({ id: 'd', title: '二' });
  assert.equal((await service.list()).items.length, 3);
  for (const bad of [{ title: '' }, { title: 'x', url: 'javascript:alert(1)' }, { title: 'x', collected_on: '2027-01-01' }, { title: 'x', collected_on: '2026-02-30' }, { title: 'x', folder_id: 'nope' }]) await assert.rejects(service.add({ id: crypto.randomUUID(), ...bad }), PracticeError);
  assert.equal((await service.list()).items.length, 3);
});

test('changing: only the fields sent, and an old version changes nothing, tags included', async () => {
  const { service } = make();
  await service.add({ id: 'a', title: '猫', summary: '旧', tags: ['a'] }); await service.add({ id: 'b', title: '屋' });
  const changed = await service.update({ number: 1, revision: 0, summary: '新', tags: ['b', 'c'], related: ['C0002'] });
  assert.deepEqual([changed.title, changed.summary, changed.tags, changed.revision, changed.near], ['猫', '新', ['b', 'c'], 1, [2]]);
  await assert.rejects(service.update({ number: 1, revision: 0, tags: ['lost'], related: [] }), status(409));
  assert.deepEqual([(await service.get(1)).tags, (await service.get(1)).near, (await service.get(2)).near], [['b', 'c'], [2], [1]]);
  // Changing something else leaves tags and links alone.
  await service.update({ number: 1, revision: 1, title: '黑猫' });
  assert.deepEqual([(await service.get(1)).tags, (await service.get(1)).near], [['b', 'c'], [2]]);
  await assert.rejects(service.update({ number: 1, revision: 2 }), PracticeError); await assert.rejects(service.update({ number: 9, revision: 0, title: 'x' }), status(404));
});

test('folders: nesting, one name per place, no loops, and only an empty one can go', async () => {
  const { service } = make();
  const design = await service.saveFolder({ id: 'design', name: '设计' }), style = await service.saveFolder({ id: 'style', name: '设计风格', parent_id: 'design' });
  await service.saveFolder({ id: 'other', name: '设计风格' });
  await assert.rejects(service.saveFolder({ id: 'again', name: '设计风格', parent_id: 'design' }), status(409));
  await assert.rejects(service.saveFolder({ id: 'slash', name: 'a/b' }), PracticeError);
  await assert.rejects(service.saveFolder({ id: 'design', parent_id: 'style', revision: 0 }), PracticeError);
  const item = await service.add({ id: 'a', title: '猫', folder_id: 'style' });
  await assert.rejects(service.archiveFolder({ id: 'design', revision: design.revision }), status(409));
  await assert.rejects(service.archiveFolder({ id: 'style', revision: style.revision }), status(409));
  await service.update({ number: 1, revision: item.revision, folder_id: null });
  await service.archiveFolder({ id: 'style', revision: 0 }); await service.archiveFolder({ id: 'design', revision: 0 });
  assert.deepEqual((await service.folders()).map(folder => folder.id), ['other']);
  assert.equal((await service.get(1)).indexed, true);
  // The name is free again.
  await service.saveFolder({ id: 'new', name: '设计' });
});

test('search joins meaning and words, prefers a folder, and leaves archived items out', async () => {
  const { service } = make();
  await service.saveFolder({ id: 'f', name: '插画' });
  await service.add({ id: 'a', title: '雪夜山屋', summary: '窗户亮着灯' }); await service.add({ id: 'b', title: '街角小店', picture: '房子里的暖光', folder_id: 'f' });
  await service.add({ id: 'c', title: 'Anime Pilot', summary: '用代码做角色' }); await service.add({ id: 'd', title: '提示词', body: `${'无关的开头。'.repeat(300)}最后写一只猫。` });
  const numbers = async (input: Parameters<CollectionService['search']>[0]) => (await service.search(input)).hits.map(hit => hit.number);
  assert.deepEqual((await numbers({ query: 'cozy house' })).sort(), [1, 2]);
  assert.equal((await numbers({ query: 'cozy house', folder_id: 'f' }))[0], 2);
  // Found deep inside a long text, and listed once although several pieces match.
  assert.deepEqual(await numbers({ query: 'cat' }), [4]);
  assert.deepEqual(await numbers({ query: '税务申报' }), []);
  const { hits, meaning } = await service.search({ query: 'anime' }); assert.deepEqual([hits, meaning], [[{ number: 3, words: ['anime'], meaning: false }], true]);
  await service.update({ number: 4, revision: 0, archived: true });
  assert.deepEqual(await numbers({ query: 'cat' }), []);
  await service.update({ number: 4, revision: 1, archived: false });
  assert.deepEqual(await numbers({ query: 'cat' }), [4]);
});

test('a broken index loses nothing: words still work, and the missed items are indexed later', async () => {
  const { service, vectors } = make();
  vectors.down = true;
  await quiet(async () => {
    assert.equal((await service.add({ id: 'a', title: '黑猫' })).indexed, false);
    const { hits, meaning } = await service.search({ query: '黑猫' }); assert.deepEqual([hits.map(hit => hit.number), meaning], [[1], false]);
  });
  vectors.down = false;
  assert.equal(await service.sync(), 1); assert.equal((await service.get(1)).indexed, true); assert.equal(await service.sync(), 0);
});

test('a text that gets shorter leaves no old pieces behind, and similar items are linked both ways', async () => {
  const { service, vectors } = make();
  await service.add({ id: 'a', title: '猫', body: '一只猫。'.repeat(1000) }); assert.ok(vectors.rows.size > 3);
  await service.update({ number: 1, revision: 0, body: '' }); assert.deepEqual([...vectors.rows.keys()], ['1:0']);
  await service.add({ id: 'b', title: '黑猫' }); await service.add({ id: 'c', title: '写代码' });
  assert.deepEqual([(await service.get(1)).near, (await service.get(2)).near, (await service.get(3)).near], [[2], [1], []]);
  await service.update({ number: 2, revision: 0, archived: true }); assert.deepEqual((await service.get(1)).near, []);
});

test('pictures: stored privately, checked, limited, and gone from storage when removed', async () => {
  const { service, bucket } = make();
  await service.add({ id: 'a', title: '猫' });
  const image = await service.addImage('C0001', png);
  assert.equal(image.type, 'image/png'); assert.deepEqual((await service.get(1)).images.map(entry => ({ ...entry })), [image]); assert.equal((await service.image(image.id)).type, 'image/png');
  await assert.rejects(service.addImage(1, new TextEncoder().encode('<html>')), status(415)); await assert.rejects(service.addImage(2, png), status(404)); await assert.rejects(service.addImage(1, new Uint8Array(0)), status(413));
  for (let index = 1; index < 10; index++) await service.addImage(1, png);
  await assert.rejects(service.addImage(1, png), PracticeError); assert.equal(bucket.files.size, 10);
  await service.removeImage({ id: image.id }); assert.equal(bucket.files.size, 9); await assert.rejects(service.image(image.id), status(404));
  await assert.rejects(new CollectionService(service.db).addImage(1, png), status(503));
});

test('an upload address works once, for one item, and not after half an hour', async () => {
  let now = clock(); const { service, db } = make(() => now);
  await service.add({ id: 'a', title: '猫' });
  const { token } = await service.allowUpload('C0001');
  assert.ok(!JSON.stringify(db.raw.prepare('SELECT * FROM collection_uploads').all()).includes(token));
  await assert.rejects(service.upload(token, new TextEncoder().encode('not a picture')), status(415));
  assert.equal((await service.upload(token, png)).number, 1); await assert.rejects(service.upload(token, png), status(403));
  const late = await service.allowUpload(1); now = new Date(now.getTime() + 31 * 60_000);
  await assert.rejects(service.upload(late.token, png), status(403)); await assert.rejects(service.upload('guess', png), status(403));
  assert.equal((await service.get(1)).images.length, 1);
});

const token = 'x'.repeat(40), site = 'https://weave.example.com';
const connect = (env: object) => async (name: string, args: object = {}) => {
    const response = await handleMcpRequest(new Request(`${site}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), { ...env, WEAVE_MCP_TOKEN: token });
    const { result } = await response!.json() as { result: { isError: boolean; structuredContent: any; content: { type: string; text: string; data?: string; mimeType?: string }[] } }; return { error: result.isError ? result.content[0].text : '', content: result.content, ...result.structuredContent };
};
/** Answers for the web while `work` runs. */
const online = async (pages: Record<string, () => Response>, work: () => Promise<void>) => {
  const real = globalThis.fetch; globalThis.fetch = (async (url: string) => pages[url]?.() ?? new Response(null, { status: 404 })) as typeof fetch;
  try { await work(); } finally { globalThis.fetch = real; }
};
test('the connector files, finds, protects the tree and takes a picture', () => online({}, async () => {
  const { env } = make(), tool = connect(env);
  assert.match((await tool('collection_folder', { name: '设计' })).error, /owner_agreed/u);
  assert.equal((await tool('collection_folder', { name: '设计', owner_agreed: true })).error, '');
  assert.equal((await tool('collection_folder', { name: '插画', parent: '设计', note: '手绘感' })).folder.path, '设计 / 插画');
  await tool('collection_folder', { name: '杂项', owner_agreed: true });
  assert.match((await tool('collection_folder', { folder: '设计/插画', parent: '' })).error, /owner_agreed/u);
  const saved = await tool('collection_save', { title: '黑猫与烟花', folder: '设计/插画', tags: ['撞色'], url: 'https://example.com/p/1', picture: '黑猫坐在栏杆上' });
  assert.deepEqual([saved.item.code, saved.item.folder, saved.item.page, saved.item.added_by], ['C0001', '设计 / 插画', `${site}/console/collection/C0001`, 'ai']);
  assert.equal((await tool('collection_save', { title: '又一次', url: 'http://example.com/p/1/' })).already_saved, true);
  assert.match((await tool('collection_save', { code: 'C0001', folder: '杂项' })).error, /owner_agreed/u);
  assert.equal((await tool('collection_save', { code: 'C0001', folder: '杂项', owner_agreed: true })).item.folder, '杂项');
  assert.equal((await tool('collection_save', { code: 'C0001', liked: '配色' })).item.liked, '配色');
  const tree = await tool('collection_tree'); assert.deepEqual([tree.folders[0].folders[0].note, tree.folders[1].items, tree.tags], ['手绘感', 1, { not_sorted: { 撞色: 1 } }]);
  const found = await tool('collection_search', { query: 'a cat' }); assert.deepEqual([found.items[0].page, found.items[0].found_by, 'body' in found.items[0]], [`${site}/console/collection/C0001`, ['meaning'], false]);
  assert.equal((await tool('collection_search', { folder: '杂项' })).total, 1); assert.equal((await tool('collection_search', {})).total, 1); assert.match((await tool('collection_search', { query: 'x', folder: '没有' })).error, /目录/u);
  assert.equal((await tool('collection_get', { codes: ['C0001'] })).items[0].picture, '黑猫坐在栏杆上');
  const { upload_url } = await tool('collection_upload', { code: 'C0001' });
  const send = (method = 'PUT') => handleMcpRequest(new Request(upload_url, { method, ...(method === 'GET' ? {} : { body: png }) }), env);
  assert.equal((await send('GET'))!.status, 405);
  const sent = await send(); assert.equal(sent!.status, 201); assert.deepEqual(await sent!.json(), { code: 'C0001', page: `${site}/console/collection/C0001` });
  assert.equal((await send())!.status, 403); assert.equal((await tool('collection_get', { codes: ['C0001'] })).items[0].images, 1);
}));

test('the connector saves a link with its cover, and an item survives a picture that fails', () => online({
  'https://a.com/post': () => new Response('<title>晨雾</title><meta name="description" content="湖边的早晨"><meta property="og:image" content="/c.png">', { headers: { 'content-type': 'text/html' } }),
  'https://a.com/c.png': () => new Response(png), 'https://a.com/text': () => new Response('no picture'),
}, async () => {
  const { env, bucket } = make(), tool = connect(env);
  const { item } = await tool('collection_save', { url: 'https://a.com/post' });
  assert.deepEqual([item.title, item.summary, item.images, 'add_picture' in item], ['晨雾', '湖边的早晨', 1, false]);
  assert.equal((await tool('collection_save', { url: 'https://a.com/post' })).already_saved, true); assert.equal(bucket.files.size, 1);
  assert.match((await tool('collection_save', { url: 'https://closed.com/x' })).error, /title/u); assert.match((await tool('collection_save', { summary: 'x' })).error, /标题/u);
  const closed = await tool('collection_save', { url: 'https://closed.com/x', title: '要登录的', summary: '自己写的' });
  assert.deepEqual([closed.item.summary, closed.item.images, closed.item.add_picture, closed.picture_problem], ['自己写的', 0, `${site}/console/collection/C0002?edit`, undefined]);
  for (const bad of ['https://a.com/text', 'http://10.0.0.1/x.png', 'nonsense']) { const kept = await tool('collection_save', { title: bad, image_url: bad }); assert.deepEqual([kept.error, kept.item.title, kept.item.images], ['', bad, 0], bad); assert.match(kept.picture_problem, /取不到/u, bad); }
  assert.equal((await tool('collection_save', { code: 'C0002', image_url: 'https://a.com/c.png' })).item.images, 1);
  assert.notEqual((await tool('collection_save', { code: 'C0002' })).error, '');
}));

test('the connector shows pictures, long texts in parts, and what waits to be filed', async () => {
  const { env, service } = make(), tool = connect(env);
  await service.add({ id: 'a', title: '长文', body: `${'字'.repeat(20_000)}尾巴` }); await service.add({ id: 'b', title: '旧的' }); await service.update({ number: 2, revision: 0, archived: true });
  for (let count = 0; count < 5; count++) await service.addImage(1, png);
  const plain = await tool('collection_get', { codes: ['C0001'] });
  assert.deepEqual([plain.content.length, plain.items[0].body.length, plain.items[0].body_continues_at, plain.items[0].body_length], [1, 20_000, 20_000, 20_002]);
  const rest = await tool('collection_get', { codes: ['C0001'], body_from: 20_000 }); assert.deepEqual([rest.items[0].body, 'body_continues_at' in rest.items[0]], ['尾巴', false]);
  const seen = await tool('collection_get', { codes: ['C0001'], pictures: true });
  assert.deepEqual(seen.content.slice(1), Array(4).fill({ type: 'image', data: Buffer.from(png).toString('base64'), mimeType: 'image/png' })); assert.deepEqual([seen.pictures_shown.length, seen.pictures_not_shown], [4, 1]);
  assert.equal('body' in (await tool('collection_save', { code: 'C0001', liked: '节奏' })).item, false);
  const codes = async (args: object) => (await tool('collection_search', args)).items.map((item: { code: string }) => item.code);
  assert.deepEqual([await codes({ only: 'unfiled' }), await codes({ only: 'archived' }), await codes({})], [['C0001'], ['C0002'], ['C0001']]);
  assert.notEqual((await tool('collection_search', { only: 'archived', query: 'x' })).error, ''); assert.notEqual((await tool('collection_get', { codes: ['C0001'], body_from: -1 })).error, '');
});

test('the connector tidies many at once, and asks before it moves, archives or removes', async () => {
  const { env, service } = make(), tool = connect(env);
  await service.saveFolder({ id: 'f', name: '插画' }); await service.saveFolder({ id: 'g', name: '像素' });
  for (const title of ['一', '二', '三']) await service.add({ id: title, title });
  const filed = await tool('collection_tidy', { codes: ['C0001', 'c2'], folder: '插画', add_tags: ['猫'] });
  assert.deepEqual([filed.changed, filed.folder_page], [['C0001', 'C0002'], `${site}/console/collection?folder=f`]);
  assert.match((await tool('collection_tidy', { codes: ['C0001', 'C0003'], folder: '像素' })).error, /owner_agreed/u); assert.equal((await service.get(3)).folder_id, null);
  assert.match((await tool('collection_tidy', { codes: ['C0003'], archived: true })).error, /owner_agreed/u); assert.match((await tool('collection_tidy', { codes: ['C0003', 'C0099'], folder: '像素' })).error, /C0099/u);
  assert.deepEqual((await tool('collection_tidy', { codes: ['C0001', 'C0002', 'C0003'], folder: '像素', owner_agreed: true })).changed, ['C0001', 'C0002', 'C0003']);
  assert.match((await tool('collection_folder', { folder: '插画', archived: true })).error, /owner_agreed/u); assert.notEqual((await tool('collection_folder', { folder: '像素', archived: true, owner_agreed: true })).error, '');
  assert.equal((await tool('collection_folder', { folder: '插画', archived: true, owner_agreed: true })).removed, '插画'); assert.equal((await service.folders()).length, 1);
});

test('many at once: items changed elsewhere stay as they are, and tags are added to the rest', async () => {
  const { service } = make();
  await service.saveFolder({ id: 'f', name: '插画' });
  for (const title of ['一', '二', '三']) await service.add({ id: title, title, tags: ['旧'] });
  await service.update({ number: 2, revision: 0, title: '改过' });
  const items = [1, 2, 3].map(number => ({ number, revision: 0 }));
  assert.deepEqual(await service.bulk({ items, folder_id: 'f', add_tags: ['新', '旧'] }).then(changed => changed.sort()), [1, 3]);
  assert.deepEqual((await service.list()).items.map(item => [item.number, item.folder_id, item.tags, item.revision]), [[3, 'f', ['旧', '新'], 1], [2, null, ['旧'], 1], [1, 'f', ['旧', '新'], 1]]);
  // Undo: back out of the folder, then archived and restored.
  assert.deepEqual(await service.bulk({ items: [{ number: 1, revision: 1 }], folder_id: null }), [1]); assert.equal((await service.get(1)).folder_id, null);
  assert.deepEqual(await service.bulk({ items: [{ number: 1, revision: 2 }], archived: true }), [1]); assert.equal((await service.get(1)).archived, 1);
  assert.deepEqual(await service.bulk({ items: [{ number: 1, revision: 2 }], archived: false }), []);
  for (const bad of [{ items: [] }, { items }, { items, folder_id: 'nope' }, { items: [null], archived: true }, { items, archived: 1 }, { items: Array(101).fill(items[0]), archived: true }]) await assert.rejects(service.bulk(bad), PracticeError);
});

test('small pictures are made once, fall back to the original, and go with it', async () => {
  const { service, bucket } = make(); let made = 0;
  await service.add({ id: 'a', title: '猫' }); const { id } = await service.addImage(1, png);
  const seen = async () => { const { type, body, final } = await service.image(id, true); return [type, (await new Response(body as BodyInit).arrayBuffer()).byteLength, final]; };
  assert.deepEqual(await seen(), ['image/png', png.length, false]);
  service.shrink = async () => { throw new Error('over the limit'); };
  assert.deepEqual(await quiet(seen), ['image/png', png.length, false]); assert.equal(bucket.files.size, 1);
  service.shrink = async () => { made++; return new Uint8Array(4); };
  assert.deepEqual([await seen(), await seen(), made], [['image/webp', 4, true], ['image/webp', 4, true], 1]);
  assert.equal((await service.image(id)).type, 'image/png');
  await service.removeImage({ id }); assert.equal(bucket.files.size, 0);
});

test('only public web sites are read', () => {
  for (const good of ['https://example.com/a', 'http://www.example.co.jp']) assert.equal(isPublicAddress(good), true, good);
  for (const bad of ['http://localhost:3000', 'http://127.0.0.1', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://10.0.0.1', 'https://router.local', 'https://a.internal/', 'https://intranet/', 'https://example.com:8080', 'https://user:pass@example.com', 'file:///etc/passwd', 'x']) assert.equal(isPublicAddress(bad), false, bad);
});

test('a page gives its title, description and cover, whatever order and quotes it uses', () => {
  assert.deepEqual(readPage(`<title>Old &amp; plain</title><meta content='It&#39;s "good" &#x732B;' property="og:title"><meta name=description content="two
    lines"><meta property="og:image" content="/a.png?x=1&amp;y=2">`), { title: 'It\'s "good" 猫', summary: 'two lines', cover: '/a.png?x=1&y=2' });
  assert.deepEqual(readPage('<title>\n 只有标题 </title>'), { title: '只有标题', summary: '', cover: '' });
});

test('reading a link checks every redirect and does without a broken cover', async () => {
  const pages: Record<string, () => Response> = {
    'https://a.com/': () => new Response(null, { status: 302, headers: { location: 'https://b.com/page' } }),
    'https://b.com/page': () => new Response('<title>B</title><meta property="og:image" content="cover.png">', { headers: { 'content-type': 'text/html' } }),
    'https://b.com/cover.png': () => new Response(png),
    'https://trap.com/': () => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/secret' } }),
    'https://loop.com/': () => new Response(null, { status: 302, headers: { location: 'https://loop.com/' } }),
    'https://svg.com/': () => new Response('<title>S</title><meta property="og:image" content="http://10.0.0.1/x.png">', { headers: { 'content-type': 'text/html' } }),
    'https://file.com/': () => new Response('x', { headers: { 'content-type': 'application/zip' } }),
    'https://sjis.com/': () => new Response(new Uint8Array([...new TextEncoder().encode('<title>'), 0x94, 0x4c, ...new TextEncoder().encode('</title>')]), { headers: { 'content-type': 'text/html; charset=Shift_JIS' } }),
  };
  const asked: string[] = [], read = (url: string) => previewLink(url, async address => { asked.push(address); const page = pages[address]; if (!page) throw new Error('offline'); return page(); });
  assert.deepEqual(await read('https://a.com/'), { title: 'B', summary: '', text: '', image: { type: 'image/png', data: Buffer.from(png).toString('base64') } });
  assert.deepEqual(await read('https://svg.com/'), { title: 'S', summary: '', text: '', image: null }); assert.equal((await read('https://sjis.com/')).title, '猫');
  for (const bad of ['https://trap.com/', 'https://loop.com/', 'https://file.com/', 'https://gone.com/', 'http://localhost/']) await assert.rejects(read(bad), status(422), bad);
  assert.ok(!asked.some(address => /169|10\.0|localhost/u.test(address)));
});

test('tags are sorted by what they are about, whatever their case, and the connector asks for new ones', async () => {
  const { env, service } = make(), tool = connect(env);
  const saved = await tool('collection_save', { title: '黑猫', tags: ['猫', 'Print', '新'] }); assert.deepEqual(saved.tags_to_sort, ['猫', 'Print', '新']);
  assert.equal((await tool('collection_tags', { tags: [{ tag: '猫', kind: 'subject' }, { tag: 'print', kind: 'colour' }] })).sorted, 2);
  assert.equal((await tool('collection_tags', { tags: [{ tag: 'PRINT', kind: 'style' }] })).error, '');
  assert.deepEqual((await tool('collection_tree')).tags, { style: { Print: 1 }, subject: { 猫: 1 }, not_sorted: { 新: 1 } });
  assert.deepEqual((await tool('collection_tidy', { codes: ['C0001'], add_tags: ['猫', '夜景'] })).tags_to_sort, ['夜景']);
  assert.deepEqual(groupTags(await service.kinds(), ['constructor', '猫']).map(group => group.kind), ['subject', null]);
  await service.sortTags({ tags: [{ tag: '猫', kind: '' }] }); assert.deepEqual(await service.kinds(), { print: 'style' });
  for (const bad of [undefined, [], [null], [{ tag: '猫', kind: 'toString' }], [{ tag: '', kind: 'style' }], [{ tag: '猫' }]]) await assert.rejects(service.sortTags({ tags: bad }), PracticeError);
  assert.deepEqual(await service.kinds(), { print: 'style' });
});

test('the connector compares before it saves, and adds to an item that is the same set', async () => {
  const { env, service } = make(), tool = connect(env);
  await service.saveFolder({ id: 'f', name: '插画' });
  assert.equal((await tool('collection_save', { title: '黑猫', picture: '一只猫', body: '第一段', folder: '插画' })).item.code, 'C0001');
  const held = await tool('collection_save', { title: '白猫', picture: '一只猫' });
  assert.deepEqual([held.saved, held.similar.map((item: { code: string; folder: string }) => [item.code, item.folder]), (await service.list()).items.length], [false, [['C0001', '插画']], 1]);
  assert.equal((await tool('collection_save', { title: '钓鱼的湖' })).item.code, 'C0002');
  assert.equal((await tool('collection_save', { title: '白猫', folder: '插画', compared: true })).item.folder, '插画');
  assert.equal((await tool('collection_save', { code: 'C0001', add_body: ' 第二段 ' })).error, ''); assert.equal((await service.get(1)).body, '第一段\n\n第二段');
  for (const bad of [{ title: 'x', add_body: 'y' }, { code: 'C0001', add_body: 'y', body: 'z' }, { code: 'C0001', add_body: ' ' }]) assert.match((await tool('collection_save', bad)).error, /add_body/u);
});

test('the words of a page come without its menus, scripts and markup, also when it is broken', () => {
  assert.equal(readText('<title>T</title><nav>Menu</nav><main><h1>How <b>to</b></h1><script>if (a < b) {}</script><p>First &amp; second.<br>Third</p><!-- <p>no</p> --><aside>Ads</aside></main><footer>End</footer>'), 'How to\nFirst & second.\nThird');
  assert.equal(readText('<body><header>Top</header><p>One<p>Two<script>never closed <p>Three'), 'One\nTwo');
  const start = performance.now(); readText('<nav'.repeat(250_000)); readText('<!--'.repeat(250_000)); assert.ok(performance.now() - start < 2000);
});

const answer = (fields: object) => ({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(fields) }] }] });
test('what AI answers is checked: unknown folders go, tags lose their sign, and an empty answer is refused', () => {
  const filing = { title: '做法', summary: '一句话。', points: ['先切', '再炒'], picture: '', folder: 'nowhere', tags: ['#教程', '教程', ' ', '攻略'] };
  assert.deepEqual(parseFiling(answer(filing), [{ id: 'f', path: '设计', note: '' }]), { title: '做法', summary: '一句话。\n\n- 先切\n- 再炒', picture: '', folder_id: null, tags: ['教程', '攻略'] });
  assert.throws(() => parseFiling(answer({ ...filing, title: '' }), []), status(502));
  assert.throws(() => parseFiling({ status: 'incomplete', output: [] }, []), status(502));
});
test('a request to file sends pictures apart from the text and hides why it failed', async () => {
  const material: Material = { title: 't', url: '', text: 'x'.repeat(20_000), images: [{ type: 'image/webp', data: 'AAAA' }], folders: [], tags: [] }; let sent: any;
  await createOrganizer('key', (async (_url: string, init: RequestInit) => { sent = JSON.parse(String(init.body)); return Response.json(answer({ title: 'a', summary: 'b', points: [], picture: '', folder: '', tags: [] })); }) as typeof fetch)(material);
  assert.equal(sent.store, false); assert.equal(sent.input[0].content[1].image_url, 'data:image/webp;base64,AAAA');
  assert.equal(JSON.parse(sent.input[0].content[0].text).text.length, 12_000); assert.ok(!sent.input[0].content[0].text.includes('AAAA'));
  await quiet(() => assert.rejects(createOrganizer('key', (async () => { throw new Error('secret'); }) as typeof fetch)(material), status(502)));
});
test('AI fills in only what is missing, and what the owner writes meanwhile stays', async () => {
  const { db, bucket } = make(); let during = async () => {}, asked: Material | undefined;
  let folder!: Folder;
  const service: CollectionService = new CollectionService(db, null, bucket, clock, null, async (material): Promise<Filing> => { asked = material; await during(); return { title: 'AI 标题', summary: 'AI 摘要', picture: 'AI 画面', folder_id: folder.id, tags: ['新'] }; });
  folder = await service.saveFolder({ id: crypto.randomUUID(), name: '提示词', note: '给 AI 的话' });
  const added = await service.add({ id: crypto.randomUUID(), body: '第一行\n第二行' });
  assert.equal(added.title, '第一行'); assert.equal((await service.list()).items[0].excerpt, '第一行\n第二行');
  const filed = await service.organize(added.number);
  assert.deepEqual([filed.title, filed.summary, filed.picture, filed.folder_id, filed.tags, filed.body], ['AI 标题', 'AI 摘要', '', folder.id, ['新'], '第一行\n第二行']);
  assert.deepEqual(asked?.folders, [{ id: folder.id, path: '提示词', note: '给 AI 的话' }]);
  asked = undefined; await service.organize(added.number); assert.equal(asked, undefined, 'nothing is missing, so AI is not asked');
  const picture = await service.add({ id: crypto.randomUUID(), title: '未命名图片' }); await service.addImage(picture.number, png);
  during = async () => { await service.update({ number: picture.number, revision: picture.revision, title: '我的名字', tags: ['我的'] }); };
  const mine = await service.organize(picture.number);
  assert.deepEqual([mine.title, mine.tags, mine.summary, mine.picture], ['我的名字', ['我的'], 'AI 摘要', 'AI 画面']); assert.equal(asked!.images.length, 1);
  await assert.rejects(new CollectionService(db, null, bucket, clock).organize((await service.add({ id: crypto.randomUUID(), body: 'x' })).number), status(503));
});
