import assert from 'node:assert/strict';
import test from 'node:test';
import { guardRequest } from '../features/access/server/access-guard.ts';

const issuer = 'https://team-a.cloudflareaccess.com';
const env = { ACCESS_TEAM_DOMAIN: issuer, ACCESS_AUD: 'aud-main, aud-second' };
const algorithm = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const pair = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
const stranger = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
const publicKey = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'key-1' };
const dependencies = { fetchKeys: async () => [publicKey] };
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

async function token(claims: object = {}, key = pair.privateKey, header: object = {}) {
  const body = `${encode({ alg: 'RS256', kid: 'key-1', ...header })}.${encode({ iss: issuer, aud: ['aud-main'], exp: Math.floor(Date.now() / 1000) + 600, ...claims })}`;
  const signature = await crypto.subtle.sign(algorithm.name, key, new TextEncoder().encode(body));
  return `${body}.${Buffer.from(signature).toString('base64url')}`;
}
const request = (path: string, headers: Record<string, string> = {}, origin = 'https://weave.example') => new Request(`${origin}${path}`, { headers });
const status = async (value: Request, config: object = env) => (await guardRequest(value, config, dependencies))?.status ?? 200;

test('protected paths reject requests without a token, including forged headers', async () => {
  for (const path of ['/console', '/console/atlas', '/console/moments', '/api/internal/moments', '/console/collection/C0001', '/api/internal/collection', '/api/internal/collection/images/x', '/api/internal/study', '/api/push/subscribe', '/api/notification-preferences', '/push', '/settings', '/api/internal/notifications/x', '/%61pi/internal/study', '/unknown', '/_next/image']) {
    assert.equal(await status(request(path)), 403, path);
  }
  assert.equal(await status(request('/api/internal/study', { origin: 'https://weave.example', 'x-weave-client': 'admin' })), 403);
});

test('homepage assets and the Bearer-token endpoint stay reachable', async () => {
  for (const path of ['/', '/sw.js', '/manifest.webmanifest', '/icon?v=1', '/_next/static/chunk.js', '/api/internal/notifications']) {
    assert.equal(await status(request(path), {}), 200, path);
  }
});

test('public pages are read-only without a token', async () => {
  assert.equal((await guardRequest(new Request('https://weave.example/morning-brief?date=2026-11-30'), env, dependencies)), null);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    for (const path of ['/morning-brief', '/']) assert.equal(await status(new Request(`https://weave.example${path}`, { method })), 403, `${method} ${path}`);
  }
  for (const path of ['/morning-brief/x', '/api/internal/morning-brief/history']) assert.equal(await status(request(path)), 403, path);
});

test('missing or malformed configuration fails closed', async () => {
  const signed = { 'cf-access-jwt-assertion': await token() };
  for (const config of [{}, { ACCESS_TEAM_DOMAIN: issuer }, { ACCESS_TEAM_DOMAIN: 'https://evil.example', ACCESS_AUD: 'aud-main' }]) {
    assert.equal(await status(request('/console', signed), config), 503);
  }
});

test('only correctly signed, current tokens for this application are accepted', async () => {
  const check = async (value: string) => status(request('/console', { 'cf-access-jwt-assertion': value }));
  assert.equal(await check(await token()), 200);
  assert.equal(await check(await token({ aud: 'aud-second' })), 200);
  assert.equal(await check(await token({ aud: ['other'] })), 403);
  assert.equal(await check(await token({ iss: 'https://other.cloudflareaccess.com' })), 403);
  assert.equal(await check(await token({ exp: 1 })), 403);
  assert.equal(await check(await token({ exp: undefined })), 403);
  assert.equal(await check(await token({ nbf: Math.floor(Date.now() / 1000) + 600 })), 403);
  assert.equal(await check(await token({}, stranger.privateKey)), 403);
  assert.equal(await check(await token({}, pair.privateKey, { alg: 'none' })), 403);
  assert.equal(await check(await token({}, pair.privateKey, { kid: 'unknown' })), 403);
  assert.equal(await check('not-a-token'), 403);
});

test('local bypass needs both the variable and a loopback hostname', async () => {
  const bypass = { ACCESS_LOCAL_BYPASS: 'true' };
  assert.equal(await status(request('/console', {}, 'http://localhost:8787'), bypass), 200);
  assert.equal(await status(request('/console', {}, 'http://localhost:8787'), {}), 503);
  assert.equal(await status(request('/console'), bypass), 503);
});

test('the public Morning Brief sign-up accepts POST without a token, and nothing else', async () => {
  assert.equal(await status(new Request('https://weave.example/morning-brief/subscribe', { method: 'POST' })), 200);
  for (const method of ['GET', 'PUT', 'DELETE']) assert.equal(await status(new Request('https://weave.example/morning-brief/subscribe', { method })), 403, method);
  assert.equal(await status(new Request('https://weave.example/api/push/subscribe', { method: 'POST' })), 403);
});
