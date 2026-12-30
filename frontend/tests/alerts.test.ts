import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { rawMessage, sendGmail } from '../features/alerts/gmail.ts';
import { alertFailure } from '../features/alerts/alert-service.ts';
import { testAlertRoute } from '../features/alerts/test-route.ts';
import { demoGate, isDemoWorker } from '../features/demo/gate.ts';

const config = { GMAIL_CLIENT_ID: 'client-id', GMAIL_CLIENT_SECRET: 'secret-client', GMAIL_REFRESH_TOKEN: 'secret-refresh', ALERT_EMAIL_TO: 'owner@example.test' };
const secrets = { OPENAI_API_KEY: 'secret-openai', VAPID_PRIVATE_KEY: 'secret-vapid', INTERNAL_API_TOKEN: 'secret-internal' };
const now = new Date('2026-12-22T14:59:59Z');
function database() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../migrations/0025_alert_deliveries.sql', import.meta.url), 'utf8'));
  const db = { prepare(query: string) { return { bind(...values: SQLInputValue[]) { const statement = sql.prepare(query); return {
    async first<T>() { return (statement.get(...values) as T) ?? null; },
    async all<T>() { return { results: statement.all(...values) as T[] }; },
    async run() { return { meta: { changes: Number(statement.run(...values).changes) } }; },
  }; } }; } };
  return { sql, db };
}
function fakeGoogle() {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), init: init! });
    return String(url).includes('/token') ? Response.json({ access_token: 'secret-access' }) : Response.json({ id: 'sent' });
  };
  return { calls, fetcher };
}
function decode(raw: string) {
  const message = Buffer.from(raw, 'base64url').toString('utf8');
  const [headers, encoded] = message.split('\r\n\r\n');
  return { message, headers, body: Buffer.from(encoded, 'base64').toString('utf8') };
}

test('RFC message round trips UTF-8 headers and body with base64url raw', () => {
  const subject = '[Weave] 晨报定时任务失败 · 2026-12-22', body = '错误：网络失败\n日本語 😀';
  const raw = rawMessage(config.ALERT_EMAIL_TO, subject, body);
  assert.match(raw, /^[A-Za-z0-9_-]+$/u);
  const result = decode(raw);
  assert.match(result.headers, /To: owner@example.test\r\n/u);
  assert.match(result.headers, /MIME-Version: 1.0\r\nContent-Type: text\/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64/u);
  const words = [...result.headers.matchAll(/=\?UTF-8\?B\?([^?]+)\?=/gu)];
  assert.equal(words.map(word => Buffer.from(word[1], 'base64').toString()).join(''), subject);
  assert.ok(words.every(word => word[0].length <= 75));
  assert.equal(result.body, body);
  assert.throws(() => rawMessage('a\r\nBcc: b', subject, body), /message 0/u);
});

test('Gmail exchanges a form refresh token then sends a JSON raw message', async () => {
  const { calls, fetcher } = fakeGoogle();
  await sendGmail(config, '测试', '内容', fetcher);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://oauth2.googleapis.com/token');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(new Headers(calls[0].init.headers).get('content-type'), 'application/x-www-form-urlencoded');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(String(calls[0].init.body))), { client_id: config.GMAIL_CLIENT_ID, client_secret: config.GMAIL_CLIENT_SECRET, refresh_token: config.GMAIL_REFRESH_TOKEN, grant_type: 'refresh_token' });
  assert.equal(calls[1].url, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  assert.equal(calls[1].init.method, 'POST');
  assert.equal(new Headers(calls[1].init.headers).get('authorization'), 'Bearer secret-access');
  assert.equal(new Headers(calls[1].init.headers).get('content-type'), 'application/json');
  assert.equal(decode(JSON.parse(String(calls[1].init.body)).raw).body, '内容');
});

test('missing config warns once with names only and never fetches', async t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const { calls, fetcher } = fakeGoogle();
  assert.deepEqual(await alertFailure({ GMAIL_CLIENT_SECRET: config.GMAIL_CLIENT_SECRET }, { job: 'demo_reset', error: 'failed' }, { fetcher, now }), { sent: false, reason: 'not_configured' });
  assert.equal(calls.length, 0); assert.equal(warn.mock.calls.length, 1);
  assert.deepEqual(warn.mock.calls[0].arguments, ['Failure email not configured:', 'GMAIL_CLIENT_ID, GMAIL_REFRESH_TOKEN, ALERT_EMAIL_TO']);
});

test('D1 claim dedupes concurrent calls, separates jobs and rolls over at JST midnight', async () => {
  const { sql, db } = database(); const { calls, fetcher } = fakeGoogle();
  const env = { ...config, PUSH_SUBSCRIPTIONS_DB: db };
  const failure = { job: 'morning_brief' as const, error: new TypeError('failed') };
  try {
    const results = await Promise.all([alertFailure(env, failure, { fetcher, now }), alertFailure(env, failure, { fetcher, now })]);
    assert.equal(results.filter(result => result.sent).length, 1);
    assert.equal(calls.length, 2);
    assert.equal((await alertFailure(env, { ...failure, job: 'daily_recipe' }, { fetcher, now })).sent, true);
    assert.equal((await alertFailure(env, failure, { fetcher, now: new Date('2026-12-22T15:00:00Z') })).sent, true);
    assert.equal(calls.length, 6);
    assert.deepEqual(sql.prepare('SELECT alert_day,status,error_name FROM alert_deliveries WHERE job=? ORDER BY alert_day').all('morning_brief').map(row => ({ ...row })), [
      { alert_day: '2026-12-22', status: 'sent', error_name: 'TypeError' }, { alert_day: '2026-12-23', status: 'sent', error_name: 'TypeError' },
    ]);
  } finally { sql.close(); }
});

test('failed send marks failed, logs safely, and is not retried by the service', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const { sql, db } = database(); let sends = 0;
  const fetcher: typeof fetch = async url => {
    if (String(url).includes('/token')) return Response.json({ access_token: 'secret-access' });
    sends++; return new Response(Object.values(config).join(' '), { status: 403, headers: { 'x-request-id': 'secret-access' } });
  };
  try {
    const env = { ...config, PUSH_SUBSCRIPTIONS_DB: db };
    assert.equal((await alertFailure(env, { job: 'demo_reset', error: 'failure' }, { fetcher, now })).sent, false);
    assert.equal(sql.prepare('SELECT status FROM alert_deliveries').get()?.status, 'failed');
    await alertFailure(env, { job: 'demo_reset', error: 'again' }, { fetcher, now });
    assert.equal(sends, 1);
    assert.match(JSON.stringify(log.mock.calls), /send 403/u);
    for (const secret of [...Object.values(config), 'secret-access']) assert.ok(!JSON.stringify(log.mock.calls).includes(secret));
  } finally { sql.close(); }
});

test('all known secrets are redacted before truncation and in optional detail and error name', async () => {
  const { sql, db } = database(); const { calls, fetcher } = fakeGoogle();
  const values = [config.GMAIL_CLIENT_SECRET, config.GMAIL_REFRESH_TOKEN, ...Object.values(secrets)];
  const error = new Error(values.join(' ') + '😀'.repeat(400)); error.name = config.GMAIL_CLIENT_SECRET;
  try {
    await alertFailure({ ...config, ...secrets, PUSH_SUBSCRIPTIONS_DB: db }, { job: 'morning_brief_push', error, detail: values.join(' ') }, { fetcher, now });
    const { body } = decode(JSON.parse(String(calls[1].init.body)).raw);
    for (const value of values) assert.ok(!body.includes(value));
    assert.match(body, /\[REDACTED\]/u); assert.match(body, /JST 时间：2026-12-22 23:59:59/u);
    assert.match(body, /今天此任务的后续失败不再发送邮件。/u);
    assert.equal(Array.from(body.split('\n').find(line => line.startsWith('错误信息：'))!.slice(5)).length, 300);
    assert.equal(sql.prepare('SELECT error_name FROM alert_deliveries').get()?.error_name, '[REDACTED]');
  } finally { sql.close(); }
});

test('provider bodies, malformed tokens and network exceptions never escape as errors or logs', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const secret = [...Object.values(config), 'secret-access'].join(' ');
  for (const step of ['token', 'send']) {
    const fetcher: typeof fetch = async url => String(url).includes('/token') && step === 'send'
      ? Response.json({ access_token: 'secret-access' }) : new Response(secret, { status: 401, headers: { 'x-request-id': secret } });
    await assert.rejects(sendGmail(config, '测试', '测试', fetcher), new RegExp(`^Error: ${step} 401$`, 'u'));
  }
  await assert.rejects(sendGmail(config, '测试', '测试', async () => { throw new Error(secret); }), /^Error: token 0$/u);
  await assert.rejects(sendGmail(config, '测试', '测试', async () => new Response(secret)), /^Error: token 200$/u);
  await assert.rejects(sendGmail(config, '测试', '测试', async () => Response.json({ access_token: null })), /^Error: token 200$/u);
  for (const value of Object.values(config)) assert.ok(!JSON.stringify(log.mock.calls).includes(value));
  assert.ok(!JSON.stringify(log.mock.calls).includes('secret-access'));
});

test('storage errors never throw or leak exception text', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const db = { prepare() { throw new Error(config.GMAIL_CLIENT_SECRET); } };
  assert.equal((await alertFailure({ ...config, PUSH_SUBSCRIPTIONS_DB: db }, { job: 'demo_reset', error: 'failed' })).sent, false);
  assert.ok(!JSON.stringify(log.mock.calls).includes(config.GMAIL_CLIENT_SECRET));
});

test('Gmail uses bounded HTTP retries but does not retry network exceptions', async t => {
  t.mock.method(console, 'error', () => {}); t.mock.method(console, 'warn', () => {});
  let calls = 0;
  await assert.rejects(sendGmail(config, 'test', 'test', async () => {
    calls++; return new Response('sensitive body', { status: 503, headers: { 'retry-after': '0' } });
  }), /^Error: token 503$/u);
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(sendGmail(config, 'test', 'test', async () => {
    calls++; throw new Error(config.GMAIL_CLIENT_SECRET);
  }), /^Error: token 0$/u);
  assert.equal(calls, 1);
});

test('scheduled jobs alert on exceptions and failed push, skip partial/disabled/skipped runs, and await delivery', async t => {
  t.mock.method(console, 'error', () => {});
  // Run the actual Worker entry with injected imports; OpenNext build artifacts are not needed in unit tests.
  const source = readFileSync(new URL('../worker.mjs', import.meta.url), 'utf8')
    .replace(/^import .*;\r?\n/gmu, '').replace(/^export \{.*;\r?\n/gmu, '').replace('export default', 'return');
  type Alert = { job: string; error: unknown; detail?: string };
  async function run({ cron = '50 0 * * *', demo = false, status = 'sent', enabled = true, throws = false, preferenceThrows = false, resetThrows = false } = {}) {
    const alerts: Alert[] = []; let recipes = 0, briefs = 0, resets = 0, indexed = 0;
    const worker = new Function('deps', `const { isDemoWorker, resetDemoDatabase, D1NotificationPreferences, createRecipeServiceFromEnv, createMorningBriefServiceFromEnv, alertFailure, createCollectionService } = deps; ${source}`)({
      createCollectionService: async () => ({ async sync() { indexed++; throw new Error('index'); }, async refreshNear() {} }),
      isDemoWorker,
      resetDemoDatabase: async () => { resets++; if (resetThrows) throw new Error('reset'); },
      D1NotificationPreferences: class { async read() { if (preferenceThrows) throw new Error('preferences'); return { morning_brief: enabled, daily_recipe: enabled }; } },
      createRecipeServiceFromEnv: () => ({ async getOrCreateDaily() { recipes++; if (throws) throw new Error('recipe'); }, async pushToday() { return { pushStatus: status }; } }),
      createMorningBriefServiceFromEnv: () => ({ async generateAndPushToday() { briefs++; if (throws) throw new Error('brief'); return { pushStatus: status, pushAccepted: 0, pushRejected: 2, pushInvalidated: 1 }; } }),
      alertFailure: async (_env: unknown, failure: Alert) => { await Promise.resolve(); alerts.push(failure); },
    });
    const tasks: Promise<unknown>[] = [];
    worker.scheduled({ cron }, { WEAVE_DEMO: demo ? 'true' : undefined }, { waitUntil: (task: Promise<unknown>) => tasks.push(task) });
    // The collection's index has its own task: when it fails, the other jobs go on. The demo has no collection.
    assert.equal(tasks.length, demo ? 1 : 2); await Promise.all(tasks); assert.equal(indexed, demo ? 0 : 1);
    return { alerts, recipes, briefs, resets };
  }
  for (const [cron, job] of [['0 9 * * *', 'daily_recipe'], ['50 0 * * *', 'morning_brief']]) {
    assert.equal((await run({ cron, throws: true })).alerts[0].job, job);
    assert.equal((await run({ cron, preferenceThrows: true })).alerts[0].job, job);
    assert.equal((await run({ cron, status: 'failed' })).alerts[0].job, `${job}_push`);
    for (const status of ['sent', 'partial', 'pending', 'skipped']) assert.equal((await run({ cron, status })).alerts.length, 0);
    const stopped = await run({ cron, enabled: false });
    assert.equal(stopped.alerts.length, 0); assert.equal(stopped.recipes + stopped.briefs, 0);
  }
  assert.match((await run({ status: 'failed' })).alerts[0].detail!, /accepted=0, rejected=2, invalidated=1/u);
  const demo = await run({ demo: true, resetThrows: true });
  assert.equal(demo.alerts[0].job, 'demo_reset'); assert.equal(demo.recipes + demo.briefs, 0);
  const reset = await run({ demo: true }); assert.equal(reset.resets, 1); assert.equal(reset.alerts.length, 0);
});

test('test route checks origin and demo, reports missing config, sends without D1 or dedupe', async t => {
  t.mock.method(console, 'error', () => {});
  const request = (origin?: string) => new Request('https://weave.test/api/internal/alerts/test', { method: 'POST', headers: origin ? { origin } : {} });
  const { calls, fetcher } = fakeGoogle();
  for (const origin of [undefined, 'https://other.test']) assert.equal((await testAlertRoute(request(origin), config, fetcher)).status, 403);
  assert.equal((await testAlertRoute(request('https://weave.test'), { ...config, WEAVE_DEMO: 'true' }, fetcher)).status, 403);
  assert.equal(demoGate(request('https://weave.test'))?.status, 403);
  const missing = await testAlertRoute(request('https://weave.test'), {}, fetcher);
  assert.equal(missing.status, 503);
  assert.equal((await missing.json()).error, 'Gmail 提醒未配置：缺少 GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, ALERT_EMAIL_TO');
  assert.equal(calls.length, 0);
  for (let i = 0; i < 2; i++) assert.deepEqual(await (await testAlertRoute(request('https://weave.test'), config, fetcher)).json(), { sent: true });
  assert.equal(calls.length, 4);
  const failed = await testAlertRoute(request('https://weave.test'), config, async () => new Response(config.GMAIL_CLIENT_SECRET, { status: 400 }));
  assert.equal(failed.status, 502); assert.equal((await failed.json()).error, '测试邮件发送失败（token 400）');
});
