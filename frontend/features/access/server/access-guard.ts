// Verifies the Cloudflare Access token before a request reaches Next.js.
// Everything is protected unless listed here, and missing configuration fails closed.
export type AccessEnv = { ACCESS_TEAM_DOMAIN?: string; ACCESS_AUD?: string; ACCESS_LOCAL_BYPASS?: string };
type AccessKey = JsonWebKey & { kid?: string };
type Dependencies = { fetchKeys?: (url: string) => Promise<AccessKey[]>; now?: () => number };

// Readable without sign-in. /morning-brief is a read-only page; /files only redirects into /console.
const publicPaths = new Set(['/', '/files', '/morning-brief', '/sw.js', '/manifest.webmanifest', '/icon', '/apple-icon', '/favicon.ico']);
// Public Morning Brief sign-up. The route checks the origin and only stores brief-only subscriptions.
const publicWritePaths = new Set(['/morning-brief/subscribe']);
// Called by trusted scripts; the route checks its own Bearer token.
const tokenPaths = new Set(['/api/internal/notifications']);
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

const cacheMs = 60 * 60_000;
const refreshMs = 60_000;
const cache = new Map<string, { keys: AccessKey[]; fetchedAt: number }>();

async function downloadKeys(url: string): Promise<AccessKey[]> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Access certificates request failed (${response.status}).`);
  return ((await response.json()) as { keys?: AccessKey[] }).keys ?? [];
}

const bytes = (value: string) => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
const decode = (value: string) => JSON.parse(new TextDecoder().decode(bytes(value)));

async function verify(token: string, issuer: string, audiences: string[], dependencies: Dependencies) {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const header = decode(parts[0]);
  const claims = decode(parts[1]);
  const now = (dependencies.now ?? Date.now)();
  const seconds = now / 1000;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return false;
  if (claims.iss !== issuer || typeof claims.exp !== 'number' || claims.exp <= seconds) return false;
  if (typeof claims.nbf === 'number' && claims.nbf > seconds + 60) return false;
  if (![claims.aud].flat().some(value => audiences.includes(value))) return false;

  let entry = cache.get(issuer);
  const stale = !entry || now - entry.fetchedAt > cacheMs;
  const unknownKey = entry && !entry.keys.some(key => key.kid === header.kid) && now - entry.fetchedAt > refreshMs;
  if (stale || unknownKey) {
    entry = { keys: await (dependencies.fetchKeys ?? downloadKeys)(`${issuer}/cdn-cgi/access/certs`), fetchedAt: now };
    cache.set(issuer, entry);
  }
  const jwk = entry!.keys.find(key => key.kid === header.kid);
  if (!jwk) return false;
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('jwk', jwk, algorithm, false, ['verify']);
  return crypto.subtle.verify(algorithm, key, bytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
}

const deny = (status: number, error: string) => Response.json({ error }, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** Returns a rejection response, or null when the request may continue. */
export async function guardRequest(request: Request, env: AccessEnv, dependencies: Dependencies = {}): Promise<Response | null> {
  const { hostname, pathname } = new URL(request.url);
  const reading = request.method === 'GET' || request.method === 'HEAD';
  if (reading && (publicPaths.has(pathname) || pathname.startsWith('/_next/static/'))) return null;
  if (request.method === 'POST' && publicWritePaths.has(pathname)) return null;
  if (tokenPaths.has(pathname)) return null;
  if (env.ACCESS_LOCAL_BYPASS === 'true' && localHosts.has(hostname)) return null;

  const issuer = env.ACCESS_TEAM_DOMAIN?.trim().replace(/\/+$/, '') ?? '';
  const audiences = (env.ACCESS_AUD ?? '').split(',').map(value => value.trim()).filter(Boolean);
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) || !audiences.length) {
    return deny(503, 'Access protection is not configured.');
  }
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token) return deny(403, 'Sign-in required.');
  try {
    return await verify(token, issuer, audiences, dependencies) ? null : deny(403, 'Sign-in required.');
  } catch (error) {
    console.error('Access verification failed.', error instanceof Error ? error.message : error);
    return deny(403, 'Sign-in required.');
  }
}
