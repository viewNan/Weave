// OAuth 2.1 for the MCP connector: dynamic client registration, PKCE (S256) codes and rotating refresh tokens.
// Only the owner can approve a client, because the approval page sits behind Cloudflare Access.
import type { PracticeDatabase } from '../practice/service.ts';

export const ACCESS_TTL = 60 * 60;
export const REFRESH_TTL = 30 * 24 * 60 * 60;
const CODE_TTL = 5 * 60;
export const SCOPE = 'weave';

export class OAuthError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) { super(message); this.code = code; this.status = status; }
}

export type Client = { id: string; name: string; redirect_uris: string[] };

const encoder = new TextEncoder();
function base64url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}
export async function sha256(value: string) { return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))); }
export function randomToken(bytes = 32) { return base64url(crypto.getRandomValues(new Uint8Array(bytes))); }

/** Redirects go to HTTPS sites or to a loopback address on this computer (Codex, Claude Code). */
export function validRedirect(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2000) return false;
  try {
    const url = new URL(value);
    if (url.hash || url.username || url.password) return false;
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch { return false; }
}

export class OAuthStore {
  db: PracticeDatabase;
  now: () => number;
  constructor(db: PracticeDatabase, now = () => Date.now()) { this.db = db; this.now = now; }
  private seconds() { return Math.floor(this.now() / 1000); }

  async register(input: Record<string, unknown>) {
    const uris = Array.isArray(input.redirect_uris) ? input.redirect_uris : [];
    if (!uris.length || uris.length > 10 || !uris.every(validRedirect)) throw new OAuthError('invalid_redirect_uri', 'redirect_uris must be HTTPS or loopback URLs.');
    const rawName = typeof input.client_name === 'string' ? input.client_name.trim() : '';
    const name = (rawName || 'MCP client').slice(0, 100);
    const id = `mcp_${randomToken(18)}`;
    await this.db.prepare('INSERT INTO mcp_clients (id,name,redirect_uris,created_at) VALUES (?,?,?,?)')
      .bind(id, name, JSON.stringify(uris), new Date(this.now()).toISOString()).run();
    return { client_id: id, client_name: name, redirect_uris: uris, grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'], token_endpoint_auth_method: 'none', client_id_issued_at: this.seconds() };
  }

  async client(id: unknown): Promise<Client | null> {
    if (typeof id !== 'string' || id.length > 100) return null;
    const row = await this.db.prepare('SELECT id,name,redirect_uris FROM mcp_clients WHERE id=?').bind(id).first<{ id: string; name: string; redirect_uris: string }>();
    return row ? { id: row.id, name: row.name, redirect_uris: JSON.parse(row.redirect_uris) } : null;
  }

  /** Checks an authorization request; the approval page and the approval route both call it. */
  async authorization(params: Record<string, unknown>) {
    const client = await this.client(params.client_id);
    if (!client) throw new OAuthError('invalid_client', '找不到这个客户端，请在 AI 应用里重新连接。');
    const redirectUri = String(params.redirect_uri ?? '');
    if (!client.redirect_uris.includes(redirectUri)) throw new OAuthError('invalid_request', '回调地址与注册的不一致。');
    if (params.response_type !== 'code') throw new OAuthError('unsupported_response_type', '只支持 code 授权。');
    const challenge = String(params.code_challenge ?? '');
    if (params.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/u.test(challenge)) throw new OAuthError('invalid_request', '缺少 PKCE（S256）。');
    const state = typeof params.state === 'string' ? params.state.slice(0, 1000) : '';
    return { client, redirectUri, challenge, state };
  }

  async issueCode(params: Record<string, unknown>) {
    const { client, redirectUri, challenge, state } = await this.authorization(params);
    const code = randomToken();
    await this.db.prepare('INSERT INTO mcp_codes (hash,client_id,redirect_uri,challenge,expires_at) VALUES (?,?,?,?,?)')
      .bind(await sha256(code), client.id, redirectUri, challenge, this.seconds() + CODE_TTL).run();
    const target = new URL(redirectUri);
    target.searchParams.set('code', code);
    if (state) target.searchParams.set('state', state);
    return target.toString();
  }

  private async tokens(clientId: string) {
    const access = randomToken(), refresh = randomToken(), now = this.seconds(), created = new Date(this.now()).toISOString();
    const insert = 'INSERT INTO mcp_tokens (hash,kind,client_id,expires_at,created_at) VALUES (?,?,?,?,?)';
    await this.db.batch([
      this.db.prepare(insert).bind(await sha256(access), 'access', clientId, now + ACCESS_TTL, created),
      this.db.prepare(insert).bind(await sha256(refresh), 'refresh', clientId, now + REFRESH_TTL, created),
    ]);
    return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL, refresh_token: refresh, scope: SCOPE };
  }

  async exchange(params: Record<string, unknown>) {
    if (params.grant_type === 'authorization_code') {
      const hash = await sha256(String(params.code ?? ''));
      // Marking the code used in the same statement stops a second exchange of the same code.
      const claimed = await this.db.prepare('UPDATE mcp_codes SET used=1 WHERE hash=? AND used=0 AND expires_at>?').bind(hash, this.seconds()).run();
      if (!claimed.meta.changes) throw new OAuthError('invalid_grant', 'Code is invalid, expired or already used.');
      const row = await this.db.prepare('SELECT client_id,redirect_uri,challenge FROM mcp_codes WHERE hash=?').bind(hash).first<{ client_id: string; redirect_uri: string; challenge: string }>();
      if (!row || row.client_id !== params.client_id || row.redirect_uri !== params.redirect_uri) throw new OAuthError('invalid_grant', 'Code does not match this client.');
      if (await sha256(String(params.code_verifier ?? '')) !== row.challenge) throw new OAuthError('invalid_grant', 'PKCE verification failed.');
      return this.tokens(row.client_id);
    }
    if (params.grant_type === 'refresh_token') {
      const hash = await sha256(String(params.refresh_token ?? ''));
      const revoked = await this.db.prepare("UPDATE mcp_tokens SET revoked=1 WHERE hash=? AND kind='refresh' AND revoked=0 AND expires_at>? AND client_id=?")
        .bind(hash, this.seconds(), String(params.client_id ?? '')).run();
      if (!revoked.meta.changes) throw new OAuthError('invalid_grant', 'Refresh token is invalid or expired.');
      return this.tokens(String(params.client_id));
    }
    throw new OAuthError('unsupported_grant_type', 'Unsupported grant_type.');
  }

  /** Returns the client id for a valid access token, or null. */
  async verify(token: string) {
    const row = await this.db.prepare("SELECT client_id FROM mcp_tokens WHERE hash=? AND kind='access' AND revoked=0 AND expires_at>?")
      .bind(await sha256(token), this.seconds()).first<{ client_id: string }>();
    return row?.client_id ?? null;
  }

  async audit(clientId: string, tool: string, ok: boolean) {
    await this.db.prepare('INSERT INTO mcp_audit (client_id,tool,ok,created_at) VALUES (?,?,?,?)')
      .bind(clientId, tool.slice(0, 100), ok ? 1 : 0, new Date(this.now()).toISOString()).run();
  }
}
