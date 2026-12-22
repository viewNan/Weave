import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchWithRetry } from '../shared/fetch-retry.ts';

const quiet = <T>(run: (logs: { level: string; args: unknown[] }[]) => Promise<T>) => async () => {
  const { warn, error } = console; const logs: { level: string; args: unknown[] }[] = [];
  console.warn = (...args: unknown[]) => logs.push({ level: 'warn', args });
  console.error = (...args: unknown[]) => logs.push({ level: 'error', args });
  try { return await run(logs); } finally { console.warn = warn; console.error = error; }
};
const sequence = (...responses: (() => Response)[]) => {
  const calls: RequestInit[] = [];
  const fetcher: typeof fetch = async (_url, init) => { calls.push(init!); return responses[calls.length - 1](); };
  return { calls, fetcher };
};

test('retries 429 and 5xx up to twice, then returns the success', quiet(async logs => {
  const delays: number[] = [];
  const { calls, fetcher } = sequence(() => new Response('', { status: 503, headers: { 'x-request-id': 'req_1' } }), () => new Response('', { status: 429 }), () => Response.json({ ok: true }));
  const init = { method: 'POST', body: 'same body' };
  const response = await fetchWithRetry('Test', 'https://api.example.test', init, { fetcher, sleep: async ms => { delays.push(ms); } });
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(calls.length, 3); assert.ok(calls.every(call => call === init));
  assert.deepEqual(delays, [500, 1000]);
  assert.deepEqual(logs.map(log => log.level), ['warn', 'warn']);
  assert.deepEqual(logs[0].args, ['Test request failed; retrying.', { status: 503, requestId: 'req_1', attempt: 1, delayMs: 500 }]);
}));

test('gives up after three attempts and logs the final failure', quiet(async logs => {
  const { calls, fetcher } = sequence(...Array(3).fill(() => new Response('', { status: 500 })));
  const response = await fetchWithRetry('Test', 'https://api.example.test', {}, { fetcher, sleep: async () => {} });
  assert.equal(response.status, 500); assert.equal(calls.length, 3);
  assert.deepEqual(logs.at(-1), { level: 'error', args: ['Test request failed.', { status: 500, requestId: null, attempt: 3 }] });
}));

test('does not retry client errors', quiet(async logs => {
  for (const status of [400, 401, 404, 408, 409, 422]) {
    const { calls, fetcher } = sequence(() => new Response('', { status }));
    assert.equal((await fetchWithRetry('Test', 'https://api.example.test', {}, { fetcher, sleep: async () => assert.fail('no wait') })).status, status);
    assert.equal(calls.length, 1);
  }
  assert.ok(logs.every(log => log.level === 'error'));
}));

test('network errors are thrown at once and never replayed', quiet(async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => { calls++; throw new TypeError('offline'); };
  await assert.rejects(fetchWithRetry('Test', 'https://api.example.test', {}, { fetcher }), /offline/);
  assert.equal(calls, 1);
}));

test('Retry-After seconds are honoured and capped; absent or date values use backoff', quiet(async () => {
  for (const [header, expected] of [['3', 3000], ['0', 0], ['120', 10_000], ['Wed, 21 Oct 2026 07:28:00 GMT', 500], ['', 500]] as const) {
    const delays: number[] = [];
    const { fetcher } = sequence(() => new Response('', { status: 429, headers: header ? { 'retry-after': header } : {} }), () => new Response('ok'));
    await fetchWithRetry('Test', 'https://api.example.test', {}, { fetcher, sleep: async ms => { delays.push(ms); } });
    assert.deepEqual(delays, [expected], header);
  }
}));
