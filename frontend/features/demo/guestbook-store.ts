// Storage and HTTP handlers of the demo guestbook. The demo Worker uses its own database; the production Worker
// reads the same letters through DEMO_GUESTBOOK_DB, so the owner can review and delete them behind Access.
import { requireSameOrigin } from '../recipes/server/auth.ts';
import { RecipeError } from '../recipes/domain.ts';
import { isDemoWorker, visitorAddress, type DemoEnv } from './gate.ts';
import { readDraft, type Letter, type LetterDraft } from './guestbook.ts';

type Statement = { bind(...values: (string | number)[]): { run(): Promise<unknown>; first<T>(): Promise<T | null>; all<T>(): Promise<{ results: T[] }> } };
export type GuestbookDatabase = { prepare(sql: string): Statement };
export type GuestbookEnv = DemoEnv & { PUSH_SUBSCRIPTIONS_DB?: unknown; DEMO_GUESTBOOK_DB?: unknown };

const VISITOR_LIMIT = 5, VISITOR_WINDOW_MS = 10 * 60_000, SITE_LIMIT = 200, DAY_MS = 86_400_000, LIST_LIMIT = 200;
export const LETTER_REFUSED = '这条留言无法寄出。';

async function hash(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
const changed = (result: unknown) => (result as { meta?: { changes?: number } }).meta?.changes === 1;

async function visitorHash(db: GuestbookDatabase, address: string) {
  await db.prepare('INSERT INTO demo_guestbook_salt (id,salt) VALUES (1,?) ON CONFLICT DO NOTHING').bind(crypto.randomUUID()).run();
  const row = await db.prepare('SELECT salt FROM demo_guestbook_salt WHERE id=?').bind(1).first<{ salt: string }>();
  if (!row) throw new Error('The guestbook salt is missing.');
  return hash(`${row.salt}:${address}`);
}

export async function listLetters(db: GuestbookDatabase) {
  return (await db.prepare('SELECT id,page,x,y,name,message,created_at FROM demo_guestbook WHERE deleted_at IS NULL ORDER BY created_at DESC,id LIMIT ?').bind(LIST_LIMIT).all<Letter>()).results;
}

/** Stores a letter and returns it with the key that deletes it, or null when a limit refuses it.
 *  The limits are part of the insert, so letters sent at the same moment cannot slip past them. */
export async function addLetter(db: GuestbookDatabase, draft: LetterDraft, address: string, now = new Date()) {
  const visitor = await visitorHash(db, address), deleteKey = crypto.randomUUID();
  const letter: Letter = { id: crypto.randomUUID(), ...draft, created_at: now.toISOString() };
  const since = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const result = await db.prepare(`INSERT INTO demo_guestbook (id,page,x,y,name,message,visitor_hash,delete_key_hash,created_at)
    SELECT ?,?,?,?,?,?,?,?,?
    WHERE (SELECT COUNT(*) FROM demo_guestbook WHERE visitor_hash=? AND created_at>?)<?
      AND (SELECT COUNT(*) FROM demo_guestbook WHERE created_at>?)<?
      AND NOT EXISTS (SELECT 1 FROM demo_guestbook WHERE visitor_hash=? AND message=?)`)
    .bind(letter.id, letter.page, letter.x, letter.y, letter.name, letter.message, visitor, await hash(deleteKey), letter.created_at,
      visitor, since(VISITOR_WINDOW_MS), VISITOR_LIMIT, since(DAY_MS), SITE_LIMIT, visitor, letter.message).run();
  return changed(result) ? { letter, deleteKey } : null;
}

/** Without a key this is the owner's delete; a visitor must show the key they were given. */
export async function deleteLetter(db: GuestbookDatabase, id: string, deleteKey?: string, now = new Date()) {
  const sql = "UPDATE demo_guestbook SET deleted_at=?,name='',message='' WHERE id=? AND deleted_at IS NULL";
  const result = deleteKey === undefined
    ? await db.prepare(sql).bind(now.toISOString(), id).run()
    : await db.prepare(`${sql} AND delete_key_hash=?`).bind(now.toISOString(), id, await hash(deleteKey)).run();
  return changed(result);
}

const headers = { 'Cache-Control': 'private, no-store' };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > 5000) return null;
  try { const body = JSON.parse(text); return body && typeof body === 'object' && !Array.isArray(body) ? body : null; } catch { return null; }
}
async function guarded(run: () => Promise<Response>) {
  try { return await run(); } catch (error) {
    if (error instanceof RecipeError) return reply({ error: error.message }, error.status);
    console.error('Demo guestbook failed.', error);
    return reply({ error: '数据服务暂不可用，请稍后重试。' }, 500);
  }
}

/** /api/demo/guestbook: open to every visitor, on the demo Worker only. */
export function visitorRoute(request: Request, env: GuestbookEnv) {
  return guarded(async () => {
    if (!isDemoWorker(env) || !env.PUSH_SUBSCRIPTIONS_DB) return reply({ error: 'Not found' }, 404);
    const db = env.PUSH_SUBSCRIPTIONS_DB as GuestbookDatabase;
    if (request.method === 'GET') return reply({ letters: await listLetters(db) });
    requireSameOrigin(request);
    const body = await readBody(request);
    if (request.method === 'DELETE') {
      const removed = typeof body?.id === 'string' && typeof body.deleteKey === 'string' && await deleteLetter(db, body.id, body.deleteKey);
      return removed ? reply({ ok: true }) : reply({ error: '删除失败。' }, 404);
    }
    const draft = readDraft(body);
    const saved = draft && await addLetter(db, draft, visitorAddress(request));
    return saved ? reply(saved, 201) : reply({ error: LETTER_REFUSED }, 422);
  });
}

/** /api/internal/guestbook: the owner's view on the production Worker, which Access protects. The demo gate closes it too. */
export function ownerRoute(request: Request, env: GuestbookEnv) {
  return guarded(async () => {
    if (isDemoWorker(env)) return reply({ error: 'Not found' }, 404);
    if (!env.DEMO_GUESTBOOK_DB) return reply({ error: '还没有连接演示站的数据库。' }, 503);
    const db = env.DEMO_GUESTBOOK_DB as GuestbookDatabase;
    if (request.method === 'GET') return reply({ letters: await listLetters(db) });
    requireSameOrigin(request);
    const body = await readBody(request);
    return typeof body?.id === 'string' && await deleteLetter(db, body.id) ? reply({ ok: true }) : reply({ error: '删除失败。' }, 404);
  });
}
