// Generates one Morning Brief locally and prints it. Nothing is saved or pushed, but the OpenAI call is billed.
// Reads recent history from D1 (read-only) so the freshness filter behaves as it does in production.
// Usage: node --experimental-strip-types --env-file=.dev.vars scripts/preview-brief.mjs <prompts.json> <database> [--regenerate "instructions"] [--dry-run]
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { DAILY_CATEGORIES } from '../features/morning-brief/config/content-policy.ts';
import { OpenAIMorningBriefProvider } from '../features/morning-brief/infrastructure/openai-morning-brief-provider.ts';
import { todayJst } from '../features/morning-brief/server/jst-date.ts';
import { keepFreshItems } from '../features/morning-brief/services/keep-fresh-items.ts';

const args = process.argv.slice(2);
const [file, database] = args;
if (!file || !database) throw new Error('Usage: preview-brief.mjs <prompts.json> <database> [--regenerate "instructions"] [--dry-run]');
const flag = args.indexOf('--regenerate');
const prompts = JSON.parse(readFileSync(file, 'utf8'));

const query = spawnSync('npx', ['--no-install', 'wrangler', 'd1', 'execute', database, '--remote', '--json', '--command',
  'SELECT brief_date, items_json FROM morning_briefs ORDER BY brief_date DESC LIMIT 8'], { encoding: 'utf8' });
if (query.status !== 0) throw new Error(`Could not read history: ${query.stderr || query.stdout}`);
const rows = JSON.parse(query.stdout)[0].results.map(row => ({ date: row.brief_date, items: JSON.parse(row.items_json || '[]') }));
const date = todayJst();
const recentItems = rows.filter(row => row.date < date).slice(0, 7).flatMap(row => row.items);
const saved = rows.find(row => row.date === date);
const regeneration = flag < 0 ? {} : { instructions: args[flag + 1] ?? '', previousBrief: { headlines: (saved ?? rows[0])?.items.map(item => item.headline) ?? [] } };
console.log(`date ${date}, history stories ${recentItems.length}, previous headlines ${regeneration.previousBrief?.headlines.length ?? 0}`);
if (args.includes('--dry-run')) process.exit(0);
if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not set. Add it to .dev.vars.');

const started = Date.now();
const generated = await new OpenAIMorningBriefProvider(process.env.OPENAI_API_KEY, prompts)
  .generate({ date, categories: DAILY_CATEGORIES, recentItems, ...regeneration });
const brief = keepFreshItems(generated, date, recentItems);
console.log(`\n${brief.speechText}\n`);
console.log(`seconds ${Math.round((Date.now() - started) / 1000)}, stories ${brief.items.length}`);
for (const item of brief.items) console.log(`${item.category}  ${item.eventDate}  ${item.headline}`);
if (saved) console.log(`headlines identical to today's saved brief: ${brief.items.filter(item => saved.items.some(old => old.headline === item.headline)).length}`);
