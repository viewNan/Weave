// Uploads private Morning Brief prompts to D1.
// Usage: node scripts/upload-brief-prompts.mjs <prompts.json> <database> --local|--remote
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Extra arguments are passed to Wrangler, for example --persist-to for a throwaway local database.
const [file, database, target, ...rest] = process.argv.slice(2);
if (!file || !database || !['--local', '--remote'].includes(target)) {
  console.error('Usage: node scripts/upload-brief-prompts.mjs <prompts.json> <database> --local|--remote');
  process.exit(1);
}
const { editorialRules, runtimePrompt } = JSON.parse(readFileSync(file, 'utf8'));
for (const field of ['reportDateJST', 'currentTimeJST', 'historyEvents']) {
  if (!runtimePrompt?.includes(`{{${field}}}`)) throw new Error(`runtimePrompt is missing {{${field}}}.`);
}
if (!editorialRules?.trim()) throw new Error('editorialRules is empty.');
const quote = value => `'${value.replaceAll("'", "''")}'`;
const sql = [['morning_brief_rules', editorialRules], ['morning_brief_runtime', runtimePrompt]]
  .map(([name, content]) => `INSERT INTO private_prompts (name,content,updated_at) VALUES (${quote(name)},${quote(content)},datetime('now')) ON CONFLICT(name) DO UPDATE SET content=excluded.content,updated_at=excluded.updated_at;`)
  .join('\n');
const directory = mkdtempSync(join(tmpdir(), 'brief-prompts-'));
try {
  const path = join(directory, 'prompts.sql');
  writeFileSync(path, sql, { mode: 0o600 });
  const result = spawnSync('npx', ['--no-install', 'wrangler', 'd1', 'execute', database, target, '--yes', '--file', path, ...rest], { stdio: 'inherit' });
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(directory, { recursive: true, force: true });
}
