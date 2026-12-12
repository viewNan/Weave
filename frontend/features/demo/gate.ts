// Request gate for the company demo Worker. The demo is public: anyone with the link gets in without signing in,
// so this only keeps the features that must stay off in the demo closed.
import { isMcpPath } from '../mcp/http.ts';
import { hiddenInDemo } from './pages.ts';

export type DemoEnv = { WEAVE_DEMO?: string };
export const isDemoWorker = (env: DemoEnv) => env.WEAVE_DEMO === 'true';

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

/** Returns a response for the demo Worker, or null when the request may continue to the app. */
export function demoGate(request: Request): Response | null {
  const url = new URL(request.url);
  if ((request.method === 'GET' || request.method === 'HEAD') && hiddenInDemo(url.pathname)) return Response.redirect(new URL('/console', url), 303);
  if (demoBlocked(request.method, url.pathname)) return Response.json({ error: DEMO_DISABLED_MESSAGE }, { status: 403, headers });
  return null;
}
