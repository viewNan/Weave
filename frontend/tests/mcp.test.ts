import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { handleMcpRequest } from '../features/mcp/http.ts';
import { OAuthStore, sha256, validRedirect } from '../features/mcp/oauth.ts';
import { parseImport } from '../features/practice/import-format.ts';
import type { PracticeDatabase, Statement } from '../features/practice/service.ts';

class SqlStatement implements Statement {
  db: DatabaseSync; query: string; values: SQLInputValue[];
  constructor(db: DatabaseSync, query: string, values: SQLInputValue[] = []) { this.db = db; this.query = query; this.values = values; }
  bind(...values: unknown[]) { return new SqlStatement(this.db, this.query, values as SQLInputValue[]); }
  first<T>(): Promise<T | null> { return Promise.resolve((this.db.prepare(this.query).get(...this.values) ?? null) as T | null); }
  all<T>(): Promise<{ results: T[] }> { return Promise.resolve({ results: this.db.prepare(this.query).all(...this.values) as T[] }); }
  rawRun() { return { meta: { changes: Number(this.db.prepare(this.query).run(...this.values).changes) } }; }
  run() { return Promise.resolve(this.rawRun()); }
}
class TestDatabase implements PracticeDatabase {
  raw = new DatabaseSync(':memory:');
  constructor() {
    for (const name of ['0013_practice', '0014_practice_question_numbers', '0018_practice_upgrade', '0019_practice_question_type', '0020_practice_content_history', '0021_practice_templates', '0022_practice_planner', '0023_mcp_oauth', '0024_practice_companies'])
      this.raw.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'));
  }
  prepare(sql: string) { return new SqlStatement(this.raw, sql); }
  async batch(statements: Statement[]) {
    this.raw.exec('BEGIN');
    try { const result = statements.map(statement => (statement as SqlStatement).rawRun()); this.raw.exec('COMMIT'); return result; }
    catch (error) { this.raw.exec('ROLLBACK'); throw error; }
  }
}

const origin = 'https://weave.example';
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => new Request(`${origin}${path}`, {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('MCP drill guide, prompts and append-only hands-off workflow', async () => {
  const db = new TestDatabase();
  const token = 'test-token-for-drills-'.repeat(3);
  const env = { PUSH_SUBSCRIPTIONS_DB: db, WEAVE_MCP_TOKEN: token };
  const rpc = async (method: string, params?: unknown) => (await (await handleMcpRequest(post('/mcp', { jsonrpc: '2.0', id: 1, method, params }, { authorization: `Bearer ${token}` }), env))!.json()) as any;
  const tool = async (name: string, args = {}) => {
    const { result } = await rpc('tools/call', { name, arguments: args });
    assert.equal(result.isError, false, result.content[0].text);
    return result.structuredContent;
  };
  const init = (await rpc('initialize')).result;
  assert.deepEqual(init.capabilities.prompts, { listChanged: false });
  for (const rule of ['practice_drill_guide', 'Never create a new set', 'primary set', 'practice_import', 'practice_add_plan', 'preview=true', 'preview=false', 'updated=0', 'user confirmation']) assert.ok(init.instructions.includes(rule), rule);
  // Some apps cut the text at about 2,000 characters.
  const seen = init.instructions.slice(0, 2000); for (const rule of ['collection_search', 'collection_save', 'add_picture', 'moments_add', 'never fill in feelings', 'practice_overview', 'practice_record', 'practice_drill_guide']) assert.ok(seen.includes(rule), rule);
  const registered = (await rpc('tools/list')).result.tools.find((entry: any) => entry.name === 'practice_drill_guide');
  assert.equal(registered.annotations.readOnlyHint, true);
  const guide = await tool('practice_drill_guide');
  assert.equal(guide.interview.name, '面接快反');
  assert.equal(guide.gd.name, '資料読み取り型GD');
  for (const mode of [guide.interview, guide.gd]) assert.equal(mode.question_type, '快反');
  assert.match(guide.interview.prompt, /60–150.*前置き.*修饰.*转折/u);
  assert.match(guide.interview.script, /一文一義.*結論|一文一義, conclusion/u);
  assert.ok(guide.interview.example.prompt.length >= 60 && guide.interview.example.prompt.length <= 150);
  assert.match(guide.interview.outline, /質問の核心：/u);
  assert.match(guide.gd.outline, /議論の核心・局面：/u);
  assert.match(guide.gd.script, /30–45s/u);
  assert.match(guide.calibration, /weak.*shaky\/unknown/u);
  assert.match(guide.calibration, /question_type="快反".*status="weak"/u);
  const coach = (await rpc('prompts/get', { name: 'quick_drill_coach' })).result.messages[0].content.text;
  const note = '要点：<是否抓住核心>\n卡壳：<原话或卡顿处>\n替换：<更自然的商务日语短句>\n下次：<1条可执行的改进点>';
  for (const text of [guide.coaching_note_format, coach]) assert.ok(text.includes(note));
  assert.match(coach, /Never invent experience or answers/u);
  assert.match(coach, /Editing or archiving questions needs confirmation/u);
  const listSchema = (await rpc('tools/list')).result.tools.find((entry: any) => entry.name === 'practice_list_questions').inputSchema;
  assert.equal(listSchema.properties.question_type.type, 'string');
  assert.deepEqual(parseImport(guide.import_template).errors, []);
  assert.equal(parseImport(guide.import_template).groups[0].items[0].question_type, '快反');
  assert.match(guide.workflow.join('\n'), /practice_import[^\n]*preview=true[^\n]*0 errors AND updated=0/u);
  assert.deepEqual((await rpc('prompts/list')).result.prompts.map((entry: any) => entry.name), ['quick_drill_generate', 'quick_drill_coach']);
  for (const name of ['quick_drill_generate', 'quick_drill_coach']) {
    const prompt = (await rpc('prompts/get', { name })).result;
    assert.equal(prompt.messages[0].role, 'user');
    assert.match(prompt.messages[0].content.text, /practice_drill_guide/u);
  }
  const generate = (await rpc('prompts/get', { name: 'quick_drill_generate' })).result.messages[0].content.text;
  for (const instruction of [guide.workflow.join('\n'), generate]) {
    assert.match(instruction, /overview\.plans.*existing non-archived plan on overview\.study_day/u);
    assert.match(instruction, /covers the drill category.*group_ids.*or has title="快反"/u);
    assert.match(instruction, /reuse it instead of creating a duplicate/u);
    assert.match(instruction, /Only if none exists, call practice_add_plan/u);
  }
  for (const params of [undefined, null, [], {}, { name: 'unknown' }, { name: 'toString' }, { name: 42 }])
    assert.equal((await rpc('prompts/get', params)).error.code, -32602);
  assert.deepEqual((await rpc('prompts/list', { cursor: 'opaque', _meta: { progressToken: 'list' } })).result,
    (await rpc('prompts/list')).result);
  assert.deepEqual((await rpc('prompts/get', { name: 'quick_drill_generate', _meta: { progressToken: 'get' }, cursor: 'ignored', arguments: { unexpected: 'x', nested: { arbitrary: true } } })).result,
    (await rpc('prompts/get', { name: 'quick_drill_generate' })).result);

  const small = await tool('practice_save_set', { name: 'Small' });
  const primary = await tool('practice_save_set', { name: 'Primary' });
  await tool('practice_import', { set_id: primary.id, text: '# 通常\nQ: 既存の質問', preview: false });
  const overview = await tool('practice_overview');
  assert.equal(overview.sets.find((set: any) => set.id === primary.id).questions, 1);
  assert.equal(overview.sets.find((set: any) => set.id === small.id).questions, 0);
  const source = guide.import_template;
  const preview = await tool('practice_import', { set_id: primary.id, text: source, preview: true });
  assert.deepEqual([preview.errors.length, preview.added, preview.updated, preview.imported], [0, 1, 0, false]);
  assert.equal((await tool('practice_import', { set_id: primary.id, text: source, preview: false })).imported, true);
  const refreshed = await tool('practice_overview');
  const group = refreshed.groups.find((entry: any) => entry.name === '快反');
  await tool('practice_add_plan', { day: refreshed.study_day, title: '快反', group_ids: [group.id] });
  const replay = await tool('practice_import', { set_id: primary.id, text: source, preview: true });
  assert.deepEqual([replay.added, replay.updated, replay.unchanged], [0, 0, 1]);
  const changed = await tool('practice_import', { set_id: primary.id, text: source.replace('<核心>', '新しい核心'), preview: true });
  assert.equal(changed.updated, 1);
  assert.equal(changed.imported, false);
  const final = await tool('practice_overview');
  const drills = await tool('practice_list_questions', { question_type: '快反' });
  assert.equal(drills.total, 1);
  assert.equal((await tool('practice_list_questions', { question_type: '  快反  ' })).total, 1);
  assert.equal((await tool('practice_list_questions', { question_type: '快' })).total, 0);
  assert.equal((await tool('practice_list_questions', { question_type: '  ' })).total, 2);
  assert.equal((await tool('practice_list_questions', { question_type: '快反', status: 'weak' })).total, 0);
  await tool('practice_record', { question: drills.questions[0].id, rating: 'shaky', note: '要点：未抓住核心' });
  assert.equal((await tool('practice_list_questions', { question_type: ' 快反 ', status: 'weak' })).total, 1);
  await tool('practice_import', { set_id: primary.id, text: '# 通常\nQ: Case test\nTYPE: BuSiNeSs', preview: false });
  assert.equal((await tool('practice_list_questions', { question_type: ' business ' })).total, 1);
  assert.equal((await tool('practice_list_questions', { question_type: 'BUSINESS' })).total, 1);
  assert.equal((await tool('practice_list_questions', { question_type: 'business', status: 'weak' })).total, 0);
  // Stored labels are trimmed as well as the filter argument.
  db.raw.prepare("UPDATE practice_items SET question_type = '  BuSiNeSs  ' WHERE prompt = 'Case test'").run();
  assert.equal((await tool('practice_list_questions', { question_type: 'business' })).total, 1);
  assert.equal(final.sets.length, 2);
  assert.equal(final.plans[0].day, refreshed.study_day);
  assert.deepEqual(final.plans[0].group_ids, [group.id]);
});

async function connect(db: TestDatabase) {
  const env = { PUSH_SUBSCRIPTIONS_DB: db };
  const registered = await (await handleMcpRequest(post('/oauth/register', { client_name: 'Codex', redirect_uris: ['http://127.0.0.1:5555/callback'] }), env))!.json() as { client_id: string };
  const verifier = 'v'.repeat(50), challenge = await sha256(verifier);
  const location = new URL(await new OAuthStore(db).issueCode({ response_type: 'code', client_id: registered.client_id, redirect_uri: 'http://127.0.0.1:5555/callback',
    code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz' }));
  assert.equal(location.searchParams.get('state'), 'xyz');
  const form = new URLSearchParams({ grant_type: 'authorization_code', code: location.searchParams.get('code')!, client_id: registered.client_id,
    redirect_uri: 'http://127.0.0.1:5555/callback', code_verifier: verifier });
  const tokenRequest = () => new Request(`${origin}/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form });
  const token = await handleMcpRequest(tokenRequest(), env);
  assert.equal(token!.status, 200);
  // A code works only once.
  assert.equal((await handleMcpRequest(tokenRequest(), env))!.status, 400);
  return { env, client: registered.client_id, tokens: await token!.json() as { access_token: string; refresh_token: string } };
}

test('redirects must be HTTPS or loopback', () => {
  assert.ok(validRedirect('https://chatgpt.com/connector_platform_oauth_redirect'));
  assert.ok(validRedirect('http://localhost:33418/callback'));
  for (const bad of ['http://evil.example/cb', 'javascript:alert(1)', 'https://a.example/#x', 42]) assert.equal(validRedirect(bad), false);
});

test('MCP needs a token and advertises OAuth metadata', async () => {
  const db = new TestDatabase(), env = { PUSH_SUBSCRIPTIONS_DB: db };
  const denied = await handleMcpRequest(post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }), env);
  assert.equal(denied!.status, 401);
  assert.match(denied!.headers.get('www-authenticate')!, /resource_metadata=".*oauth-protected-resource/u);
  const metadata = await (await handleMcpRequest(new Request(`${origin}/.well-known/oauth-authorization-server`), env))!.json() as Record<string, string>;
  assert.equal(metadata.authorization_endpoint, `${origin}/console/connect`);
  assert.equal(await handleMcpRequest(new Request(`${origin}/console`), env), null);
  // A short or missing fixed token is never accepted.
  assert.equal((await handleMcpRequest(post('/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' }, { authorization: 'Bearer short' }), { ...env, WEAVE_MCP_TOKEN: 'short' }))!.status, 401);
});

test('OAuth flow, PKCE, refresh rotation and tool calls', async () => {
  const db = new TestDatabase();
  const { env, client, tokens } = await connect(db);
  const call = (body: unknown, token = tokens.access_token) => handleMcpRequest(post('/mcp', body, { authorization: `Bearer ${token}` }), env);

  const init = await (await call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }))!.json() as { result: { protocolVersion: string } };
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal((await call({ jsonrpc: '2.0', method: 'notifications/initialized' }))!.status, 202);
  const list = await (await call({ jsonrpc: '2.0', id: 2, method: 'tools/list' }))!.json() as { result: { tools: { name: string }[] } };
  assert.ok(list.result.tools.some(tool => tool.name === 'practice_record'));
  assert.ok(!list.result.tools.some(tool => /delete|archive/u.test(tool.name)));

  db.raw.exec("INSERT INTO practice_sets (id,name,created_at) VALUES ('s','面试','2026-12-01T00:00:00Z')");
  const tool = async (name: string, args: Record<string, unknown>) =>
    ((await (await call({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } }))!.json()) as { result: { isError: boolean; structuredContent: Record<string, unknown>; content: { text: string }[] } }).result;
  const group = await tool('practice_add_group', { set_id: 's', name: '自我介绍' });
  assert.equal(group.isError, false);
  await tool('practice_add_question', { group_id: group.structuredContent.id, prompt: '自己紹介をしてください', code: 'A01' });
  const recorded = await tool('practice_record', { question: 'a01', rating: 'shaky', note: '回答：……\n点评：结论先行。' });
  assert.equal(recorded.isError, false);
  await tool('practice_update_question', { question: 'A01', outline: '结论→经历→志望' });
  const detail = await tool('practice_get_question', { question: 'A01' });
  assert.equal(detail.structuredContent.outline, '结论→经历→志望');
  assert.equal(detail.structuredContent.prompt, '自己紹介をしてください');
  assert.equal((detail.structuredContent.history as { note: string }[])[0].note, '回答：……\n点评：结论先行。');
  const missing = await tool('practice_get_question', { question: 'Z99' });
  assert.equal(missing.isError, true);
  assert.equal(Number(db.raw.prepare('SELECT COUNT(*) n FROM mcp_audit WHERE client_id=?').get(client)!.n), 6);

  // Refresh tokens rotate: the old one stops working after use.
  const refresh = (token: string) => handleMcpRequest(new Request(`${origin}/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: token, client_id: client }) }), env);
  const renewed = await refresh(tokens.refresh_token);
  assert.equal(renewed!.status, 200);
  assert.equal((await refresh(tokens.refresh_token))!.status, 400);
  const fresh = await renewed!.json() as { access_token: string };
  assert.equal((await call({ jsonrpc: '2.0', id: 9, method: 'ping' }, fresh.access_token))!.status, 200);
});

test('a wrong PKCE verifier or redirect is refused', async () => {
  const db = new TestDatabase(), store = new OAuthStore(db);
  const { client_id } = await store.register({ client_name: 'x', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] });
  const base = { response_type: 'code', client_id, code_challenge: await sha256('right'.repeat(10)), code_challenge_method: 'S256' };
  await assert.rejects(store.issueCode({ ...base, redirect_uri: 'https://evil.example/cb' }));
  const code = new URL(await store.issueCode({ ...base, redirect_uri: 'https://claude.ai/api/mcp/auth_callback' })).searchParams.get('code');
  await assert.rejects(store.exchange({ grant_type: 'authorization_code', code, client_id, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_verifier: 'wrong'.repeat(10) }));
});

test('full practice coverage: sets, import, templates, flags, plans, interviews, attempts, goal, export', async () => {
  const db = new TestDatabase();
  const { env, tokens } = await connect(db);
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const response = await handleMcpRequest(post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { authorization: `Bearer ${tokens.access_token}` }), env);
    const { result } = await response!.json() as { result: { isError: boolean; structuredContent: Record<string, any>; content: { text: string }[] } };
    assert.equal(result.isError, false, `${name}: ${result.content[0].text}`);
    return result.structuredContent;
  };
  const set = await tool('practice_save_set', { name: 'Sony' });
  await tool('practice_save_set', { set_id: set.id, name: 'Sony 面试' });
  const source = '# 志望動機\nQ: なぜソニーですか\nCODE: A01\nA:\n技術×感動\n\nQ: 入社後にやりたいこと\nCODE: A02';
  const preview = await tool('practice_import', { set_id: set.id, text: source });
  assert.equal(preview.added, 2);
  assert.equal(preview.imported, false);
  assert.equal((await tool('practice_list_questions', { set_id: set.id })).total, 0);
  assert.equal((await tool('practice_import', { set_id: set.id, text: source, preview: false })).imported, true);
  const imports = (await tool('practice_import_history')).imports;
  assert.equal(imports.length, 1);
  assert.equal((await tool('practice_import_history', { import_id: imports[0].id })).changes.length, 2);

  const overview = await tool('practice_overview');
  assert.equal(overview.sets[0].name, 'Sony 面试');
  const group = overview.groups[0];
  await tool('practice_update_group', { group_id: group.id, name: '志望動機・入社後' });
  await tool('practice_bulk_update', { questions: ['A01', 'A02'], starred: true });
  assert.equal((await tool('practice_list_questions', { status: 'starred' })).total, 2);
  await tool('practice_update_question', { question: 'A02', archived: true });
  assert.equal((await tool('practice_list_questions')).total, 1);
  await tool('practice_update_question', { question: 'A02', archived: false });
  assert.equal((await tool('practice_find_codes', { codes: '- A02\n- A01 hello\nZ9' })).unmatched[0], 'Z9');

  const template = await tool('practice_save_template', { name: '直前', codes: 'A01\nA02' });
  await tool('practice_save_template', { template_id: template.id, name: '直前チェック', archived: true });
  assert.equal((await tool('practice_overview')).templates.length, 0);
  assert.equal((await tool('practice_overview', { include_archived: true })).templates[0].name, '直前チェック');

  const plan = await tool('practice_add_plan', { day: '2026-12-10', title: '复习', codes: 'A01' });
  await tool('practice_update_plan', { plan_id: plan.id, day: '2026-12-11', done: true });
  await tool('practice_update_plan', { plan_id: plan.id, archived: true });
  await tool('practice_update_plan', { plan_id: plan.id, archived: false });
  const plans = (await tool('practice_overview')).plans;
  assert.equal(plans[0].day, '2026-12-11');
  assert.equal(plans[0].done, true);

  const interview = await tool('practice_add_interview', { company: 'Sony', day: '2099-01-10' });
  await tool('practice_update_interview', { interview_id: interview.id, stage: '二次面接', archived: true });
  const archived = (await tool('practice_overview', { include_archived: true })).interviews[0];
  assert.equal(archived.stage, '二次面接');
  assert.equal(archived.archived, true);

  const attempt = await tool('practice_record', { question: 'A01', note: '只记录练习' });
  await tool('practice_update_attempt', { question: 'A01', attempt_id: attempt.attempt_id, rating: 'fluent', hidden: true });
  assert.equal((await tool('practice_get_question', { question: 'A01' })).history.length, 0);

  // The interview created the company; its own answer is practised and scored apart from the shared one.
  assert.deepEqual((await tool('practice_companies')).companies.map((entry: { name: string }) => entry.name), ['Sony']);
  await tool('practice_company_add_questions', { company: ' sony ', questions: ['A01'] });
  assert.equal((await tool('practice_companies', { company: 'Sony' })).companies[0].questions[0].answer, 'shared');
  await tool('practice_company_answer', { company: 'Sony', question: 'A01', mode: 'company', outline: 'ソニー版の要点' });
  const companyAttempt = await tool('practice_record', { question: 'A01', company: 'Sony', rating: 'fluent', note: 'ソニー版で練習' });
  assert.equal(companyAttempt.answer, 'company');
  const companyView = await tool('practice_get_question', { question: 'A01', company: 'Sony' });
  assert.deepEqual([companyView.outline, companyView.history.length, companyView.answer], ['ソニー版の要点', 1, 'company']);
  assert.equal((await tool('practice_get_question', { question: 'A01' })).history.length, 0);
  await tool('practice_company_answer', { company: 'Sony', question: 'A01', mode: 'shared' });
  assert.equal((await tool('practice_get_question', { question: 'A01', company: 'Sony' })).outline, '技術×感動');
  await tool('practice_set_goal', { goal: 12 });
  assert.equal((await tool('practice_overview')).daily_goal, 12);
  assert.match((await tool('practice_export', { set_ids: [set.id] })).markdown, /なぜソニーですか/u);
});

test('cross-set moves, archived categories, duplicate codes and stale template codes', async () => {
  const db = new TestDatabase();
  const { env, tokens } = await connect(db);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const response = await handleMcpRequest(post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { authorization: `Bearer ${tokens.access_token}` }), env);
    return (await response!.json() as { result: { isError: boolean; structuredContent: Record<string, any>; content: { text: string }[] } }).result;
  };
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await call(name, args);
    assert.equal(result.isError, false, `${name}: ${result.content[0].text}`);
    return result.structuredContent;
  };
  const general = await tool('practice_save_set', { name: '通用' }), company = await tool('practice_save_set', { name: '企业' });
  await tool('practice_import', { set_id: general.id, text: '# 基本\nQ: 自己紹介\nCODE: A01\n\nQ: 他社の選考状況\nCODE: G01', preview: false });
  await tool('practice_import', { set_id: company.id, text: '# Demo社\nQ: なぜ弊社\nCODE: A01', preview: false });
  const groups = (await tool('practice_overview')).groups as { id: string; name: string }[];
  const basic = groups.find(group => group.name === '基本')!, demo = groups.find(group => group.name === 'Demo社')!;

  // A01 exists in both sets: guessing is refused and the Q-numbers are listed.
  const ambiguous = await call('practice_get_question', { question: 'A01' });
  assert.equal(ambiguous.isError, true);
  assert.match(ambiguous.content[0].text, /Q0001.*Q0003|Q0003.*Q0001/u);

  // Moving keeps the attempt history; a code that is taken in the target set is refused.
  await tool('practice_record', { question: 'G01', rating: 'shaky', note: 'n' });
  await tool('practice_update_question', { question: 'G01', group_id: demo.id });
  const moved = await tool('practice_get_question', { question: 'G01' });
  assert.equal(moved.set, '企业');
  assert.equal(moved.history.length, 1);
  assert.equal((await call('practice_update_question', { question: 'Q0001', group_id: demo.id })).isError, true);

  // Archiving a category hides its questions without touching their own flag.
  await tool('practice_save_template', { name: 'T', codes: 'G01\nQ0001\nZZ9' });
  await tool('practice_update_group', { group_id: demo.id, archived: true });
  const listed = await tool('practice_list_questions');
  assert.deepEqual(listed.questions.map((item: { number: string }) => item.number), ['Q0001']);
  const withArchived = await tool('practice_list_questions', { include_archived: true });
  assert.equal(withArchived.total, 3);
  assert.ok(withArchived.questions.every((item: { archived: boolean }) => !item.archived));
  const found = await tool('practice_find_codes', { codes: 'G01\nQ0001\nZZ9' });
  assert.deepEqual([found.questions.length, found.archived[0].code, found.archived[0].group_archived, found.unmatched], [1, 'G01', true, ['ZZ9']]);
  assert.deepEqual((await tool('practice_overview')).templates[0].missing_codes, ['G01', 'ZZ9']);
  // With the company copy hidden, A01 now resolves to the visible one.
  assert.equal((await tool('practice_get_question', { question: 'A01' })).number, 'Q0001');
});
