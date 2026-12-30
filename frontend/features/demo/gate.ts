// Request gate for the company demo Worker. The demo is public: anyone with the link gets in without signing in,
// so this only keeps the features that must stay off in the demo closed.
import { isMcpPath } from '../mcp/http.ts';
import { hiddenInDemo } from './pages.ts';

type RateLimiter = { limit(options: { key: string }): Promise<{ success: boolean }> };
export type DemoEnv = { WEAVE_DEMO?: string; DEMO_REQUEST_LIMIT?: RateLimiter; DEMO_WRITE_LIMIT?: RateLimiter };
export const isDemoWorker = (env: DemoEnv) => env.WEAVE_DEMO === 'true';

const headers = { 'Cache-Control': 'private, no-store' };
/** Shown by the client through t(), so the key is the Chinese source text in messages.ts. */
export const DEMO_DISABLED_MESSAGE = '演示环境中无法使用此功能。';
export const DEMO_BUSY_MESSAGE = '操作太频繁，请等一分钟再试。';

// Features that send push notifications, call AI services, open the MCP connector or hold private notes stay off in the demo.
const blockedPrefixes = ['/api/internal/alerts', '/api/internal/guestbook', '/api/internal/moments', '/api/internal/collection', '/api/push', '/api/internal/notifications', '/api/internal/mcp', '/console/connect', '/morning-brief/subscribe',
  '/api/internal/morning-brief/regenerate', '/api/internal/morning-brief/push', '/api/internal/recipes/daily/push', '/api/internal/recipes/notifications'];
const readOnlyPaths = new Set(['/api/notification-preferences']);

export function demoBlocked(method: string, pathname: string) {
  if (isMcpPath(pathname)) return true;
  if (blockedPrefixes.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`))) return true;
  return readOnlyPaths.has(pathname) && method !== 'GET' && method !== 'HEAD';
}

/** Returns a response for the demo Worker, or null when the request may continue to the app. */
export function demoGate(request: Request): Response | null {
  const url = new URL(request.url);
  if ((request.method === 'GET' || request.method === 'HEAD') && hiddenInDemo(url.pathname)) return Response.redirect(new URL('/console', url), 303);
  if (demoBlocked(request.method, url.pathname)) return Response.json({ error: DEMO_DISABLED_MESSAGE }, { status: 403, headers });
  return null;
}

/** Who a request counts for: the address, or for IPv6 the /64 a visitor owns. */
export function visitorAddress(request: Request) {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
}

/** Slows down one visitor who sends far more requests than a person would, so nobody can use up the demo's
 *  daily Worker and database quota. */
export async function demoRateLimit(request: Request, env: DemoEnv): Promise<Response | null> {
  const key = visitorAddress(request);
  const writes = request.method !== 'GET' && request.method !== 'HEAD';
  for (const limiter of [env.DEMO_REQUEST_LIMIT, writes ? env.DEMO_WRITE_LIMIT : undefined]) {
    if (limiter && !(await limiter.limit({ key })).success) return Response.json({ error: DEMO_BUSY_MESSAGE }, { status: 429, headers: { ...headers, 'Retry-After': '60' } });
  }
  return null;
}
