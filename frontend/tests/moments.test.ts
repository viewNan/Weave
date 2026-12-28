import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { handleMcpRequest } from '../features/mcp/http.ts';
import { addMonths, amountLabels, amountsFor, changedMind, followUpLabels, invites, japanToday, kindLabels, lookBackLabels, lookHints, monthAnswers, monthQuestions, newestFirst, pastDay, prompts, recentMonths, weekOf, writtenTime, type Moment } from '../features/moments/domain.ts';
import { exportMoments, noteText } from '../features/moments/export.ts';
import { MomentService } from '../features/moments/service.ts';
import { onlyRemoves, transcribeMoment } from '../features/moments/transcribe.ts';
import { PracticeError } from '../features/practice/domain.ts';
import type { PracticeDatabase, Statement } from '../features/practice/service.ts';
import { messages, translate } from '../shared/i18n/messages.ts';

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
  constructor() { for (const name of ['0023_mcp_oauth', '0027_moments', '0028_moments_open_kinds', '0029_moments_look_backs']) this.raw.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8')); }
  prepare(sql: string) { return new SqlStatement(this.raw, sql); }
  batch(statements: Statement[]) { return Promise.all(statements.map(statement => statement.run())); }
}
const clock = () => new Date('2026-12-24T16:00:00Z'); // 01:00 on 25 December in Japan
const make = () => { const db = new TestDatabase(); return { db, service: new MomentService(db, clock) }; };
const status = (code: number) => (error: unknown) => error instanceof PracticeError && error.status === code;

test('days follow the Japanese calendar; weeks start on Monday, across years too', () => {
  assert.equal(japanToday(clock()), '2026-12-25');
  assert.equal(weekOf('2026-12-27'), '2026-12-21'); assert.equal(weekOf('2026-12-21'), '2026-12-21'); assert.equal(weekOf('2027-01-01'), '2026-12-28');
  assert.equal(addMonths('2026-11', 3), '2027-02'); assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.deepEqual(recentMonths('2027-01-05', 3), ['2026-11', '2026-12', '2027-01']);
  assert.throws(() => pastDay('2026-12-26', '2026-12-25'), PracticeError); assert.throws(() => pastDay('2026-02-30', '2026-12-25'), PracticeError);
});

test('the time a note was written is read on the Japanese clock, past midnight too', () => {
  assert.equal(writtenTime('2026-12-18T14:47:05.123Z'), '23:47'); assert.equal(writtenTime('2026-12-31T15:03:00.000Z'), '00:03');
});

test('one sentence is enough, and sending it twice keeps one note', async () => {
  const { db, service } = make();
  const saved = await service.add({ id: 'a', text: ' 把椅子摆成了一圈。 ' });
  assert.deepEqual([saved.text, saved.kind, saved.happened_on, saved.source, saved.revision], ['把椅子摆成了一圈。', 'other', '2026-12-25', 'me', 0]);
  // A repeat that arrives after midnight changes the words, not the day.
  await new MomentService(db, () => new Date('2026-12-26T16:00:00Z')).add({ id: 'a', text: '把椅子摆成了半圈。', kind: 'decision', happened_on: '2026-01-01' });
  assert.equal((await service.list()).moments[0].happened_on, '2026-12-25');
  const { moments, today } = await service.list();
  assert.equal(today, '2026-12-25'); assert.deepEqual(moments.map(value => [value.text, value.kind]), [['把椅子摆成了半圈。', 'decision']]);
  // Once a note was edited, a late repeat of the first request must not undo the edit.
  await service.update({ id: 'a', revision: 0, care: '大家能看见彼此' });
  await assert.rejects(service.add({ id: 'a', text: '旧的' }), status(409));
  assert.equal((await service.list()).moments[0].text, '把椅子摆成了半圈。');
});

test('opening up the kinds keeps every older note exactly as it was', () => {
  const raw = new DatabaseSync(':memory:'), migrate = (name: string) => raw.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'));
  migrate('0027_moments');
  const insert = (id: string, kind: string) => raw.prepare(`INSERT INTO moments (id, text, kind, happened_on, context, hard, did, later, care, look_back, source, revision, created_at, updated_at)
    VALUES (?, '搬了三次桌子。', ?, '2026-12-01', '1', '2', '3', '4', '5', 'same', 'ai', 7, '2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z')`).run(id, kind);
  for (const kind of ['rough', 'decision', 'surprise', 'told', 'other']) insert(kind, kind);
  assert.throws(() => insert('new', 'curious'), /CHECK/u);
  const rows = () => raw.prepare('SELECT * FROM moments ORDER BY id').all(), before = rows();
  migrate('0028_moments_open_kinds');
  assert.deepEqual(rows(), before);
  insert('new', 'curious'); assert.equal(rows().length, 6);
  const kept = rows(); migrate('0029_moments_look_backs');
  assert.deepEqual(rows().map(row => ({ ...row })), kept.map(row => ({ ...row, look_back_note: '', look_back_on: '', look_back_past: '[]' })));
});

test('bad input is refused', async () => {
  const { service } = make();
  for (const input of [{ text: 'x' }, { id: 'a', text: '  ' }, { id: 'a', text: 'x', kind: 'sad' }, { id: 'a', text: 'x'.repeat(10_001) }, { id: 'a', text: 'x', care: 3 }])
    await assert.rejects(service.add(input), PracticeError, JSON.stringify(input).slice(0, 60));
  // The database takes any kind, so the service has to refuse unknown ones, in edits too.
  await service.add({ id: 'b', text: 'x' }); await assert.rejects(service.update({ id: 'b', revision: 0, kind: 'sad' }), PracticeError); await service.execute({ action: 'remove', id: 'b', revision: 0 });
  await assert.rejects(service.execute({ action: 'clear' }), PracticeError);
  assert.equal((await service.list()).moments.length, 0);
});

test('edits and deletes made from an old version are refused, not merged silently', async () => {
  const { service } = make();
  await service.add({ id: 'a', text: '原来的' });
  const first = await service.update({ id: 'a', revision: 0, text: '手机上改的', kind: 'decision', look_back: 'same' });
  assert.deepEqual([first.revision, first.look_back], [1, 'same']);
  await assert.rejects(service.update({ id: 'a', revision: 0, text: '电脑上改的' }), status(409));
  await assert.rejects(service.remove({ id: 'a', revision: 0 }), status(409));
  assert.equal((await service.list()).moments[0].text, '手机上改的');
  await assert.rejects(service.update({ id: 'a', revision: 1 }), PracticeError);
  await assert.rejects(service.update({ id: 'a', revision: 1, look_back: 'great' }), PracticeError);
  await service.remove({ id: 'a', revision: 1 });
  await assert.rejects(service.remove({ id: 'a', revision: 1 }), status(404));
  await assert.rejects(service.update({ id: 'a', revision: 1, text: 'x' }), status(404));
});

test('looking at a decision again keeps what was thought before', async () => {
  const { service } = make();
  await service.add({ id: 'a', text: '把书单减到四本。', kind: 'decision' });
  const first = await service.update({ id: 'a', revision: 0, look_back: 'same' });
  assert.deepEqual([first.look_back_on, first.look_back_past], ['2026-12-25', []]);
  await service.update({ id: 'a', revision: 1, look_back_note: '真的读完了' });
  // Without look_again it is a correction: nothing goes to the past and the words stay.
  const corrected = await service.update({ id: 'a', revision: 2, look_back: 'unsure' });
  assert.deepEqual([corrected.look_back, corrected.look_back_note, corrected.look_back_past], ['unsure', '真的读完了', []]);
  const again = await service.update({ id: 'a', revision: 3, look_back: 'different', look_again: true });
  assert.deepEqual([again.look_back, again.look_back_note, again.look_back_past], ['different', '', [{ answer: 'unsure', note: '真的读完了', on: '2026-12-25' }]]);
  assert.equal(changedMind(again), true); assert.equal(changedMind(corrected), false);
  // From an old version nothing is kept twice or lost.
  await assert.rejects(service.update({ id: 'a', revision: 3, look_back: 'same', look_again: true }), status(409));
  assert.deepEqual((await service.list()).moments, [again]);
  await assert.rejects(service.update({ id: 'a', revision: 4, look_back_note: 3 }), PracticeError);
  await assert.rejects(service.update({ id: 'a', revision: 4, look_back_past: '[]' }), PracticeError);
  // The first look has no past, and clearing one leaves no day.
  await service.add({ id: 'b', text: 'x', kind: 'decision' });
  assert.deepEqual((await service.update({ id: 'b', revision: 0, look_back: 'same', look_again: true })).look_back_past, []);
  assert.equal((await service.update({ id: 'b', revision: 1, look_back: '' })).look_back_on, '');
});

test('monthly answers keep "forgot" and "did not come up" apart from "none" and from no answer', async () => {
  const { service } = make();
  const saved = await service.saveMonth({ month: '2026-12', revision: null, answers: { spoke: 'none', held: 'forgot', thought: 'absent' } });
  assert.equal(saved.revision, 0);
  assert.deepEqual((await service.list()).months, [{ month: '2026-12', revision: 0, answers: { spoke: 'none', held: 'forgot', thought: 'absent' } }]);
  await assert.rejects(service.saveMonth({ month: '2026-12', revision: null, answers: {} }), status(409));
  assert.equal((await service.saveMonth({ month: '2026-12', revision: 0, answers: { spoke: 'few' } })).revision, 1);
  await assert.rejects(service.saveMonth({ month: '2026-12', revision: 0, answers: {} }), status(409));
  for (const month of ['2027-01', '2026-13', 'x', null]) await assert.rejects(service.saveMonth({ month, revision: null, answers: {} }), PracticeError);
  assert.ok(amountsFor('thought').includes('absent')); assert.throws(() => monthAnswers({ spoke: 'absent' }), PracticeError);
  assert.throws(() => monthAnswers({ mood: 'few' }), PracticeError); assert.throws(() => monthAnswers([]), PracticeError);
});

const note = (values: Partial<Moment>): Moment => ({ id: 'n', text: '', kind: 'other', happened_on: '2026-12-25', context: '', hard: '', did: '', later: '', care: '', look_back: '', look_back_note: '', look_back_on: '', look_back_past: [], source: 'me', revision: 0, created_at: '', updated_at: '', ...values });
test('export follows the chosen range and language, and leaves unanswered things out', () => {
  const notes = [note({ text: '试了先念一段再聊。', kind: 'decision', care: '先让人\n有话说' }), note({ happened_on: '2026-07-01', text: '借了六把椅子。', source: 'ai' }), note({ happened_on: '2026-06-30', text: '最早的一条。' })];
  const months = [{ month: '2026-12', revision: 0, answers: { spoke: 'forgot', thought: 'few' } as const }, { month: '2026-11', revision: 0, answers: {} }];
  const t = (message: string, ...values: (string | number)[]) => translate('zh-CN', message, ...values);
  const half = exportMoments(notes, months, 'half', '2026-12-25', t);
  assert.match(half, /## 2026-12-25\n\n试了先念一段再聊。\n\n- 做了个决定\n- 你当时最在意什么？ 先让人 有话说\n- 现在回头看：先放着/u);
  assert.match(half, /借了六把椅子[^#]*AI 帮忙记的/u); assert.doesNotMatch(half, /最早的一条|2026-11|难在哪儿/u);
  assert.match(half, /跟老师、上司说话的时候：说了自己的想法：想不起来\n- 问别人之前，自己先想好了：一两次/u);
  assert.match(exportMoments(notes, months, 'all', '2026-12-25', t), /最早的一条/u);
  const looked = note({ kind: 'decision', look_back: 'different', look_back_note: '少摆\n几本', look_back_past: [{ answer: 'unsure', note: '', on: '' }, { answer: 'same', note: '挺好', on: '2026-12-18' }] });
  assert.match(exportMoments([looked], [], 'all', '2026-12-25', t), /- 现在回头看：会换个做法 少摆 几本\n- 2026-12-18选过「还会这么选」 挺好\n- 之前选过「说不清」/u);
  assert.doesNotMatch(exportMoments(notes, months, 'month', '2026-12-25', t), /借了六把椅子/u);
  for (const language of ['ja', 'en'] as const) assert.doesNotMatch(exportMoments([note({ text: 'x', kind: 'decision' })], months, 'all', '2026-12-25', (message, ...values) => translate(language, message, ...values)), /现在回头看|每月回想|闪光点/u);
  assert.deepEqual([note({ id: 'a', created_at: '1' }), note({ id: 'b', created_at: '2' }), note({ id: 'c', happened_on: '2026-12-26' })].sort(newestFirst).map(value => value.id), ['c', 'b', 'a']);
});

test('copying one note takes its words and only the answers that were written', () => {
  const plain = { text: '第一行\n第二行', context: '', hard: '', did: '', later: '', care: '' } as Moment;
  const zh = (message: string) => message;
  assert.equal(noteText(plain, zh), '第一行\n第二行');
  assert.equal(noteText({ ...plain, care: '不想拖', hard: '没时间' }, zh), '第一行\n第二行\n\n难在哪儿？\n没时间\n\n你当时最在意什么？\n不想拖');
  assert.equal(noteText({ ...plain, kind: 'decision', look_back: 'same', look_back_note: '读完了' }, zh), '第一行\n第二行\n\n现在回头看：还会这么选\n读完了');
});

test('tidying speech may only take words out', () => {
  assert.equal(onlyRemoves('嗯，今天那个，路过面包店，排队的人太多，我就，就走了。', '今天路过面包店，排队的人太多，我就走了。'), true);
  assert.equal(onlyRemoves('今天路过面包店，我就走了。', '今天路过面包店，我很快就走了。'), false, 'adds a word');
  assert.equal(onlyRemoves('我先走了，后来下雨。', '后来下雨，我先走了。'), false, 'changes the order');
  assert.equal(onlyRemoves('今天路过新开的面包店，排队的人太多，我就走了。', '面包店人多。'), false, 'summarises');
});

const audio = new Blob(['sound'], { type: 'audio/mp4;codecs=mp4a.40.2' });
const said = '嗯……那个，桌子搬了三次，又搬回原来的地方。', tidied = '桌子搬了三次，又搬回原来的地方。';
const openai = (tidy: () => Response | Promise<Response>, calls: { url: string; init: RequestInit }[] = [], text = said) => (async (url: string, init: RequestInit) => {
  calls.push({ url, init }); return url.endsWith('/transcriptions') ? Response.json({ text }) : tidy();
}) as unknown as typeof fetch;
const answer = (text: string, state = 'completed') => Response.json({ status: state, output: [{ type: 'message', content: [{ type: 'output_text', text }] }] });

test('speech becomes the exact words plus a tidied version, using the cheap models without storing anything', async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  assert.deepEqual(await transcribeMoment('key', audio, openai(() => answer(tidied), calls)), { raw: said, clean: tidied });
  const form = calls[0].init.body as FormData, body = JSON.parse(String(calls[1].init.body));
  assert.equal(form.get('model'), 'gpt-transcribe'); assert.deepEqual(form.getAll('languages[]'), ['zh', 'ja', 'en']); assert.equal(form.has('language'), false);
  assert.equal((form.get('file') as File).name, 'recording.mp4');
  assert.deepEqual([body.model, body.reasoning.effort, body.store, body.input], ['gpt-6-luna', 'none', false, said]);
});

test('when tidying fails or rewrites, the words as spoken are kept', async t => {
  t.mock.method(console, 'error', () => {});
  for (const tidy of [() => new Response('', { status: 400 }), () => answer('今天搬了桌子，感觉很棒！'), () => answer(tidied, 'incomplete'), () => answer(''), () => { throw new TypeError('network'); }])
    assert.deepEqual(await transcribeMoment('key', audio, openai(tidy)), { raw: said, clean: said });
});

test('speech problems are reported plainly and nothing said reaches the log', async t => {
  const log = t.mock.method(console, 'error', () => {});
  await assert.rejects(transcribeMoment(undefined, audio), status(503)); await assert.rejects(transcribeMoment('key', new Blob([])), status(422));
  await assert.rejects(transcribeMoment('key', audio, openai(() => answer(''), [], ' ')), status(422));
  await assert.rejects(transcribeMoment('key', audio, (async () => new Response(said, { status: 400 })) as unknown as typeof fetch), status(502));
  await assert.rejects(transcribeMoment('key', audio, (async () => { throw new TypeError(said); }) as unknown as typeof fetch), status(502));
  assert.doesNotMatch(JSON.stringify(log.mock.calls.map(call => call.arguments)), /桌子/u);
});

test('an AI app can read and add notes through MCP, but not change or delete them', async () => {
  const db = new TestDatabase(), token = 'test-token-for-moments-'.repeat(3);
  await new MomentService(db, () => new Date('2026-11-28T03:00:00Z')).add({ id: 'mine', text: '海报改到第四版。', kind: 'rough', hard: '字太多' });
  await new MomentService(db, clock).saveMonth({ month: '2026-11', revision: null, answers: { held: 'forgot' } });
  const rpc = async (method: string, params?: unknown) => (await (await handleMcpRequest(new Request('https://weave.example/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }), { PUSH_SUBSCRIPTIONS_DB: db, WEAVE_MCP_TOKEN: token }))!.json() as any).result;
  const call = (name: string, args = {}) => rpc('tools/call', { name, arguments: args });
  assert.match((await rpc('initialize')).instructions, /moments_list[^]*never fill in feelings/u);
  assert.deepEqual((await rpc('tools/list')).tools.map((tool: { name: string }) => tool.name).filter((name: string) => name.startsWith('moments')), ['moments_list', 'moments_add']);

  const added = (await call('moments_add', { text: '邻居送了薄荷。', kind: 'told', happened_on: '2026-12-01', id: 'mine', source: 'me' })).structuredContent.note;
  assert.equal(added.written_by, 'ai'); assert.equal(added.happened_on, japanToday()); assert.notEqual(added.id, 'mine'); assert.equal('care' in added, false);
  const all = (await call('moments_list')).structuredContent;
  assert.deepEqual(all.notes.map((value: any) => [value.text, value.written_by]), [['邻居送了薄荷。', 'ai'], ['海报改到第四版。', 'owner']]);
  assert.deepEqual(all.months, [{ month: '2026-11', answers: { held: 'forgot' } }]);
  assert.equal((await call('moments_list', { search: '字太多' })).structuredContent.total, 1);
  assert.equal((await call('moments_list', { from: '2026-11-01', to: '2026-11-30' })).structuredContent.total, 1);
  assert.equal((await call('moments_list', { limit: 1, offset: 1 })).structuredContent.notes[0].text, '海报改到第四版。');
  assert.equal((await call('moments_add', { text: '为什么傍晚的影子是蓝的？', kind: 'curious' })).structuredContent.note.kind, 'curious');
  assert.deepEqual((await call('moments_list', { kind: 'curious' })).structuredContent.notes.map((value: any) => value.text), ['为什么傍晚的影子是蓝的？']);
  assert.equal((await call('moments_list', { limit: 0 })).isError, true);
  assert.equal((await call('moments_add', { text: '' })).isError, true);
  // The log of AI calls holds the tool name only.
  assert.doesNotMatch(JSON.stringify(db.raw.prepare('SELECT * FROM mcp_audit').all()), /薄荷|字太多/u);
});

test('labels the page looks up by variable are translated, and leave the wording of other pages alone', () => {
  const labels = [kindLabels, followUpLabels, lookBackLabels, lookHints, amountLabels].flatMap(value => Object.values<string>(value)).concat(prompts, Object.values(invites).flat(), monthQuestions.flatMap(question => [question.tab, question.title, question.chart, ...question.answers.map(answer => answer.label)]),
    ['记一笔', '小镇', '变化', '拿过的主意', '每月回想', '记了什么', '没填', '这个月', '最近半年', '全部', '没复制上，可以存成文件。']);
  assert.deepEqual(labels.filter(label => !(label in messages)), []);
  assert.deepEqual(['Save', 'Delete', 'Edit', 'Cancel', 'Done'].map(label => translate('zh-CN', label)), ['保存', '删除', '编辑', '取消', '完成']);
});
