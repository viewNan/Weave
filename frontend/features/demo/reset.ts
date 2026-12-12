// Daily reset of the demo database. It refuses to touch a database that holds real data:
// only a database carrying the demo marker, or one with no content at all, is ever cleared.
import { DEMO_MARKER, demoSeedStatements } from './seed.ts';

type Statement = { bind(...values: (string | number | null)[]): Statement; first<T>(): Promise<T | null>; run(): Promise<unknown> };
export type DemoDatabase = { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<unknown> };

const contentTables = ['practice_sets', 'practice_items', 'practice_attempts', 'recipes', 'meal_logs', 'morning_briefs', 'atlas_maps', 'study_rounds'];

export async function isDemoDatabase(db: DemoDatabase) {
  return !!await db.prepare('SELECT 1 found FROM practice_settings WHERE key=?').bind(DEMO_MARKER).first();
}
async function isEmpty(db: DemoDatabase) {
  const row = await db.prepare(`SELECT ${contentTables.map(table => `(SELECT COUNT(*) FROM ${table})`).join('+')} total`).bind().first<{ total: number }>();
  return Number(row?.total) === 0;
}
export async function canResetDemo(db: DemoDatabase) { return await isDemoDatabase(db) || await isEmpty(db); }

/** Clears and refills the demo data in one transaction. Throws on a database that is not the demo one. */
export async function resetDemoDatabase(db: DemoDatabase, now = new Date()) {
  if (!await canResetDemo(db)) throw new Error('Refusing to reset: this database is not marked as the demo database.');
  // Restart question numbers at Q0001. If the platform refuses this, numbers simply keep counting up.
  try { await db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('practice_question_numbers','practice_attempts','practice_content_history','mcp_audit')").bind().run(); }
  catch (error) { console.warn('Demo reset could not restart numbering.', error instanceof Error ? error.message : error); }
  await db.batch(demoSeedStatements(now).map(statement => db.prepare(statement.sql).bind(...statement.values)));
}

let readyInThisIsolate = false;
/**
 * True when the bound database is the demo one. A brand-new, empty database is seeded on its first request,
 * so a fresh deploy works before the first cron run. Any other database (for example a production one bound
 * by mistake) returns false, and the Worker serves nothing from it.
 */
export async function ensureDemoDatabase(db: DemoDatabase, now = new Date()) {
  if (readyInThisIsolate) return true;
  if (!await isDemoDatabase(db)) {
    if (!await isEmpty(db)) return false;
    try { await resetDemoDatabase(db, now); } catch (error) {
      // Two first requests can race; the loser's batch fails on the fixed ids and rolls back.
      if (!await isDemoDatabase(db)) throw error;
    }
  }
  readyInThisIsolate = true;
  return true;
}
