// Access-code gate for the company demo Worker. It replaces Cloudflare Access there:
// visitors enter a shared code once, then carry a signed cookie. Missing configuration fails closed.
import { isMcpPath } from '../mcp/http.ts';
import { hiddenInDemo } from './pages.ts';

export type DemoEnv = { WEAVE_DEMO?: string; DEMO_ACCESS_CODE?: string };
export const isDemoWorker = (env: DemoEnv) => env.WEAVE_DEMO === 'true';

export const DEMO_COOKIE = 'weave_demo';
const SESSION_SECONDS = 7 * 24 * 3600;
const MIN_CODE_LENGTH = 8;
const headers = { 'Cache-Control': 'private, no-store' };
/** Shown by the client through t(), so the key is the Chinese source text in messages.ts. */
export const DEMO_DISABLED_MESSAGE = '演示环境中无法使用此功能。';

// Features that send push notifications, call AI services or open the MCP connector stay off in the demo.
const blockedPrefixes = ['/api/push', '/api/internal/notifications', '/api/internal/mcp', '/console/connect', '/morning-brief/subscribe',
  '/api/internal/morning-brief/regenerate', '/api/internal/morning-brief/push', '/api/internal/recipes/daily/push', '/api/internal/recipes/notifications'];
const readOnlyPaths = new Set(['/api/notification-preferences']);

export function demoBlocked(method: string, pathname: string) {
  if (isMcpPath(pathname)) return true;
  if (blockedPrefixes.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`))) return true;
  return readOnlyPaths.has(pathname) && method !== 'GET' && method !== 'HEAD';
}

const encoder = new TextEncoder();
const base64Url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
async function hmac(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return base64Url(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}
/** Compares two strings through their HMACs so timing does not reveal how much matched. */
async function same(secret: string, a: string, b: string) {
  const [x, y] = await Promise.all([hmac(secret, `compare:${a}`), hmac(secret, `compare:${b}`)]);
  let difference = x.length ^ y.length;
  for (let index = 0; index < Math.min(x.length, y.length); index++) difference |= x.charCodeAt(index) ^ y.charCodeAt(index);
  return difference === 0;
}

// The session is signed with the code itself, so changing the code signs everyone out.
export async function sessionToken(code: string, nowSeconds: number) {
  const expires = nowSeconds + SESSION_SECONDS;
  return `${expires}.${await hmac(code, `session:${expires}`)}`;
}
async function validSession(code: string, token: string | undefined, nowSeconds: number) {
  const [expires, signature] = (token ?? '').split('.');
  if (!/^\d{1,12}$/.test(expires ?? '') || !signature || Number(expires) <= nowSeconds) return false;
  return same(code, signature, await hmac(code, `session:${expires}`));
}
function cookie(request: Request, name: string) {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return undefined;
}
function sessionCookie(request: Request, token: string) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${DEMO_COOKIE}=${token}; Path=/; Max-Age=${SESSION_SECONDS}; HttpOnly; SameSite=Lax${secure}`;
}
/** Only same-site paths; anything else returns to the homepage. */
export function safeNext(value: unknown) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && value.length <= 2000 && !value.startsWith('/demo/') ? value : '/';
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
export function entryPage(next: string, problem: 'wrong' | 'missing' | null, status = 401) {
  const message = problem === 'wrong' ? '<p class="error" role="alert">アクセスコードが正しくありません。<br><span lang="en">The access code is not correct.</span></p>'
    : problem === 'missing' ? '<p class="error" role="alert">このデモ環境はまだ準備中です（アクセスコード未設定）。<br><span lang="en">This demo is not ready yet.</span></p>' : '';
  const form = problem === 'missing' ? '' : `<form method="post" action="/demo/enter"><input type="hidden" name="next" value="${escapeHtml(next)}">
      <label for="code">アクセスコード <span lang="en">Access code</span></label>
      <input id="code" name="code" type="password" autocomplete="off" required autofocus maxlength="200">
      <button type="submit">デモを開く <span lang="en">Open demo</span></button></form>`;
  const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Weave デモ環境</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#f8fafc;color:#0f172a;font:15px/1.6 system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif}
main{width:100%;max-width:380px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:28px}
.badge{display:inline-block;border:1px solid #fcd34d;background:#fffbeb;color:#92400e;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:600}
h1{margin:14px 0 6px;font-size:22px}p{margin:0 0 16px;color:#475569}span[lang=en]{color:#64748b;font-size:13px}
label{display:block;margin:18px 0 6px;font-weight:600}input{width:100%;height:40px;border:1px solid #cbd5e1;border-radius:8px;padding:0 12px;font-size:15px}
button{margin-top:16px;width:100%;height:40px;border:0;border-radius:8px;background:#0f172a;color:#fff;font-size:15px;font-weight:600;cursor:pointer}
.error{color:#b91c1c;margin-top:12px}.note{margin-top:20px;font-size:13px}
</style></head><body><main><span class="badge">デモ環境 · Demo</span><h1>Weave</h1>
<p>ポートフォリオ用のデモ環境です。表示されるデータはすべて架空のもので、毎日 4:00（日本時間）に初期状態へ戻ります。<br><span lang="en">A portfolio demo with fictional data, reset every day at 4:00 JST.</span></p>
${message}${form}</main></body></html>`;
  return new Response(html, { status, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex' } });
}

/** Returns a response for the demo Worker, or null when the request may continue to the app. */
export async function demoGate(request: Request, env: DemoEnv, nowSeconds = Math.floor(Date.now() / 1000)): Promise<Response | null> {
  const url = new URL(request.url);
  const code = env.DEMO_ACCESS_CODE?.trim() ?? '';
  if (code.length < MIN_CODE_LENGTH) return entryPage('/', 'missing', 503);

  if (url.pathname === '/demo/enter') {
    if (request.method !== 'POST') return Response.redirect(new URL('/', url), 303);
    let form: FormData;
    try { form = await request.formData(); } catch { return entryPage('/', 'wrong'); }
    const next = safeNext(form.get('next')), given = String(form.get('code') ?? '').trim();
    if (!given || !await same(code, given, code)) return entryPage(next, 'wrong');
    return new Response(null, { status: 303, headers: { ...headers, Location: next, 'Set-Cookie': sessionCookie(request, await sessionToken(code, nowSeconds)) } });
  }

  // A shareable link: /?code=… signs the visitor in, then drops the code from the address.
  const linked = url.searchParams.get('code');
  if (linked !== null && (request.method === 'GET' || request.method === 'HEAD')) {
    url.searchParams.delete('code');
    const next = safeNext(`${url.pathname}${url.search}`);
    if (!await same(code, linked.trim(), code)) return entryPage(next, 'wrong');
    return new Response(null, { status: 303, headers: { ...headers, Location: next, 'Set-Cookie': sessionCookie(request, await sessionToken(code, nowSeconds)) } });
  }

  if (!await validSession(code, cookie(request, DEMO_COOKIE), nowSeconds)) {
    const page = request.method === 'GET' && (request.headers.get('accept') ?? '').includes('text/html');
    return page ? entryPage(safeNext(`${url.pathname}${url.search}`), null) : Response.json({ error: 'Access code required.' }, { status: 401, headers });
  }
  if ((request.method === 'GET' || request.method === 'HEAD') && hiddenInDemo(url.pathname)) return Response.redirect(new URL('/console', url), 303);
  if (demoBlocked(request.method, url.pathname)) return Response.json({ error: DEMO_DISABLED_MESSAGE }, { status: 403, headers });
  return null;
}
