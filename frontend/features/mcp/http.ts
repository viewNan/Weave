// MCP over Streamable HTTP (stateless, JSON responses) plus the OAuth endpoints the clients discover.
// worker.mjs calls this before the Access guard: every path here checks its own credentials,
// and the approval page (/console/connect) stays behind Access.
import { PracticeError } from '../practice/domain.ts';
import { PracticeService, type PracticeDatabase } from '../practice/service.ts';
import { OAuthError, OAuthStore, SCOPE, sha256 } from './oauth.ts';
import { createCollectionService, type CollectionEnv } from '../collection/env.ts';
import { itemCode, itemPath, MAX_IMAGE_BYTES } from '../collection/domain.ts';
import { collectionTools, UPLOAD_PATH } from './collection-tools.ts';
import { momentTools } from './moment-tools.ts';
import { PictureAnswer, tools as practiceTools, type ToolContext } from './tools.ts';

export type McpEnv = CollectionEnv & { WEAVE_MCP_TOKEN?: string };
type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const tools = [...practiceTools, ...momentTools, ...collectionTools];
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Expose-Headers': 'www-authenticate, mcp-session-id' };
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...cors, ...headers } });
const paths = new Set(['/mcp', '/oauth/register', '/oauth/token', '/.well-known/oauth-authorization-server', '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp', '/.well-known/openid-configuration']);

export function isMcpPath(pathname: string) { return paths.has(pathname) || pathname.startsWith(UPLOAD_PATH); }

// Some apps, Claude Code among them, show only about the first 2,000 characters, so the essentials of every area come first.
const instructions = `Weave is the owner's personal site, with three separate areas. Nothing here can be deleted, only archived. Never invent anything about the owner. Reply in their language.

Collection (收集, collection_*): projects, ideas, design references, prompts and other things found elsewhere.
- Find: collection_search with the owner's own words, however vague. When the look matters, collection_get with pictures=true and look. Always give the owner the page link.
- Save, only when asked, and do the filing yourself: collection_tree, then collection_save, which first lists what is similar. Same thing or same set: add to that item. Similar: same folder. Top-level folders are fields, never formats such as tutorial. Nothing similar: a new subfolder. Reuse tags; sort new ones with collection_tags. In liked put only what the owner said. Then say where it went, with the page link.
- A picture you only see in the chat: save the item with a description of it and give the owner the add_picture link. A file on this computer: collection_upload.
- New top-level folders, moving filed items and archiving need the owner's agreement first.

Moments (闪光点, moments_*): the owner's private notes on what they lived through, decided or thought. moments_list reads, moments_add adds one, only when asked, in their own words; never fill in feelings, reasons or outcomes they did not mention. Ask when something could belong here or in the collection.

Interview practice (practice_*), for Japanese job hunting: start with practice_overview for the ids. Show the prompt, let the owner answer, give feedback, save it with practice_record. Preview every practice_import and show the summary first. Quick-response or GD drills: practice_drill_guide first. Ask before changing, archiving or overwriting existing answers.

More about the collection
- Read the full text of at most 3 items, only when the short hits do not settle it. When the area is clear from collection_tree, pass folder.
- A link brings its own title, description and cover; for another picture on the web pass image_url. Describe what a picture shows in picture, search relies on it.
- Tidying: collection_search with only="unfiled" shows what waits to be filed; propose where each goes, then collection_tidy changes many at once.

More about Moments: they are not practice material. Do not score them, count streaks, praise automatically, or carry them into practice questions or answers unless the owner asks. Notes cannot be changed here; the owner does that on the page.

More about interview practice

Structure: sets (question banks) contain categories (groups), which contain questions. Each question has a fixed number (Q0001), an optional own code (A01; deep dives put S before the category letter, e.g. SA01), a prompt, an outline (key points), a script (model answer), a type label and a reference link. Any tool that takes "question" accepts the id, the Q-number or the own code. Q-numbers are unique everywhere; own codes only inside one set, so when a code exists in several sets the tool refuses and lists the Q-numbers to use instead. Questions can move between categories and sets; their id, Q-number and history stay.

Progress: each practice attempt is rated fluent, shaky or unknown. A fluent attempt adds 20 points when the last scoring fluent attempt of that question is at least 1.5 hours ago (repeats sooner are recorded but add nothing); 100 means the question is passed. The study day starts at 04:00 Japan time.

How to work:
- Start with practice_overview to learn set, category, plan, interview and template ids.
- Practising an answer: show the prompt (practice_get_question), let the user answer, give feedback on structure (conclusion first, STAR), concreteness and natural Japanese, then save the answer and feedback with practice_record and a fair rating. Ask the user which rating fits if unsure.
- Bulk content: use practice_import with preview first, show the user the summary, then import with preview=false.
- For quick-response / GD drill requests, call practice_drill_guide first.
- Never create a new set for drills: use the existing primary set (most questions in practice_overview); ask once if ambiguous, so questions appear in the user's active view.
- Use practice_import to create/reuse the dedicated category (# 快反), then practice_add_plan for today's study_day.
- Confirmation exception: appending AI-generated drill questions to that dedicated category may immediately follow practice_import(preview=true) with preview=false only when error-free and updated=0; report additions afterwards. Editing or archiving existing questions still requires user confirmation.
- Nothing can be deleted. To remove something, archive it (archived=true); archiving can always be undone with archived=false. Archiving a category hides its questions too (group_archived in results) without changing each question. Attempts are hidden instead of deleted.
- Overview lists missing_codes for templates and plans whose codes no longer lead to a visible question; mention them to the user.
- Companies: each company has one practice list (practice_companies). A row uses the company's own version of the answer or the shared one; pass company to practice_get_question and practice_record when practising for that company, so the attempt counts for the right version.
- Never invent personal experiences, research results or practice that did not happen. Confirm with the user before changing many questions, archiving, or overwriting model answers.`;

const prompts = [
  { name: 'quick_drill_generate', description: 'Generate and schedule Japanese quick-response or material-reading GD drills in the existing primary set.' },
  { name: 'quick_drill_coach', description: 'Coach a Japanese quick-response or material-reading GD answer and record observed feedback.' },
];
const promptMessages: Record<string, string> = {
  quick_drill_generate: 'Call practice_drill_guide, then practice_overview. Pick the existing primary set with the most questions; ask once if ambiguous, never create a set. Calibrate from practice_list_questions(status="weak"). Generate interview or material-reading GD questions in # 快反 following the guide. Run practice_import(preview=true); if error-free and updated=0, immediately run preview=false with the identical text, then refresh practice_overview. Check overview.plans for an existing non-archived plan on overview.study_day that covers the drill category (group_ids includes the drill group id) or has title="快反"; reuse it instead of creating a duplicate. Only if none exists, call practice_add_plan for today using overview.study_day and the drill category. If any existing question would change, request confirmation first. Report added questions and the plan afterwards.',
  quick_drill_coach: 'Call practice_drill_guide and practice_overview; use practice_list_questions(status="weak") to calibrate difficulty. Choose an existing drill with practice_get_question. For interview quick-response, let the user listen once and answer with conclusion-first, 一文一義 Japanese; for material-reading GD, show the material and use a countdown without blind TTS. Wait for the actual answer; assess catching the core, active business vocabulary, safe polite endings and GD summary/confirmation/progression. Never invent experience or answers. Use this compact four-line practice_record.note format: 要点：<是否抓住核心>\n卡壳：<原话或卡顿处>\n替换：<更自然的商务日语短句>\n下次：<1条可执行的改进点>. Save only observed practice and feedback with practice_record; ask which rating fits if unsure. Editing or archiving questions needs confirmation.',
};

async function body(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get('content-type') ?? '';
  if (type.includes('application/json')) return await request.json() as Record<string, unknown>;
  return Object.fromEntries(new URLSearchParams(await request.text()));
}

/** A matching WEAVE_MCP_TOKEN secret is a fixed fallback credential; otherwise the token must come from OAuth. */
async function authenticate(request: Request, env: McpEnv, store: OAuthStore) {
  const header = request.headers.get('authorization') ?? '';
  const token = /^Bearer\s+(.+)$/iu.exec(header)?.[1]?.trim();
  if (!token) return null;
  if (env.WEAVE_MCP_TOKEN && env.WEAVE_MCP_TOKEN.length >= 32 && await sha256(token) === await sha256(env.WEAVE_MCP_TOKEN)) return 'static-token';
  return store.verify(token);
}

async function rpc(message: Rpc, service: PracticeService, store: OAuthStore, clientId: string, context: ToolContext) {
  const reply = (result: unknown) => ({ jsonrpc: '2.0', id: message.id ?? null, result });
  const error = (code: number, text: string) => ({ jsonrpc: '2.0', id: message.id ?? null, error: { code, message: text } });
  switch (message.method) {
    case 'initialize': {
      const asked = String(message.params?.protocolVersion ?? '');
      return reply({ protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0], capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
        serverInfo: { name: 'weave', title: 'Weave', version: '0.1.0' }, instructions });
    }
    case 'ping': return reply({});
    case 'prompts/list':
      if (message.params !== undefined && (!message.params || typeof message.params !== 'object' || Array.isArray(message.params))) return error(-32602, 'Invalid prompt list params');
      return reply({ prompts });
    case 'prompts/get': {
      const params = message.params;
      if (!params || typeof params !== 'object' || Array.isArray(params) || typeof params.name !== 'string'
        || !prompts.some(prompt => prompt.name === params.name))
        return error(-32602, 'Unknown prompt or invalid params');
      return reply({ description: prompts.find(prompt => prompt.name === params.name)!.description,
        messages: [{ role: 'user', content: { type: 'text', text: promptMessages[params.name] } }] });
    }
    case 'tools/list': return reply({ tools: tools.map(({ run: _run, ...tool }) => tool) });
    case 'tools/call': {
      const name = String(message.params?.name ?? ''), tool = tools.find(entry => entry.name === name);
      if (!tool) return error(-32602, `Unknown tool: ${name}`);
      const args = (message.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        const answer = await tool.run(service, args, context), result = answer instanceof PictureAnswer ? answer.data : answer;
        const pictures = answer instanceof PictureAnswer ? answer.pictures.map(({ type, data }) => ({ type: 'image', data, mimeType: type })) : [];
        await store.audit(clientId, name, true);
        return reply({ content: [{ type: 'text', text: JSON.stringify(result, null, 1) }, ...pictures], structuredContent: result, isError: false });
      } catch (failure) {
        await store.audit(clientId, name, false).catch(() => {});
        // Practice errors are user-facing messages; anything else stays on the server.
        const text = failure instanceof PracticeError ? failure.message : 'Weave 数据服务出错，请稍后重试。';
        if (!(failure instanceof PracticeError)) console.error('MCP tool failed.', name, failure instanceof Error ? failure.name : 'UnknownError');
        return reply({ content: [{ type: 'text', text }], isError: true });
      }
    }
    default:
      return message.method?.startsWith('notifications/') ? null : error(-32601, `Method not found: ${message.method}`);
  }
}

export async function handleMcpRequest(request: Request, env: McpEnv): Promise<Response | null> {
  const url = new URL(request.url);
  if (!isMcpPath(url.pathname)) return null;
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const origin = url.origin;

  if (url.pathname === '/.well-known/oauth-authorization-server' || url.pathname === '/.well-known/openid-configuration') {
    return json({ issuer: origin, authorization_endpoint: `${origin}/console/connect`, token_endpoint: `${origin}/oauth/token`,
      registration_endpoint: `${origin}/oauth/register`, response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], scopes_supported: [SCOPE] });
  }
  if (url.pathname.startsWith('/.well-known/oauth-protected-resource')) {
    return json({ resource: `${origin}/mcp`, authorization_servers: [origin], scopes_supported: [SCOPE], bearer_methods_supported: ['header'], resource_name: 'Weave' });
  }

  const db = env.PUSH_SUBSCRIPTIONS_DB as PracticeDatabase | undefined;
  if (!db) return json({ error: 'temporarily_unavailable' }, 503);
  const store = new OAuthStore(db);

  if (url.pathname === '/oauth/register' || url.pathname === '/oauth/token') {
    if (request.method !== 'POST') return json({ error: 'invalid_request' }, 405);
    try {
      const input = await body(request);
      return url.pathname === '/oauth/register' ? json(await store.register(input), 201) : json(await store.exchange(input));
    } catch (failure) {
      if (failure instanceof OAuthError) return json({ error: failure.code, error_description: failure.message }, failure.status);
      console.error('MCP OAuth request failed.', failure instanceof Error ? failure.name : 'UnknownError');
      return json({ error: 'server_error' }, 500);
    }
  }

  // The one-time address from collection_upload; the secret in it is the credential.
  if (url.pathname.startsWith(UPLOAD_PATH)) {
    if (request.method !== 'PUT' && request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'PUT, POST' });
    try {
      if (Number(request.headers.get('content-length')) > MAX_IMAGE_BYTES) throw new PracticeError('图片不能超过 10 MB。', 413);
      const { number } = await (await createCollectionService(env)).upload(url.pathname.slice(UPLOAD_PATH.length), new Uint8Array(await request.arrayBuffer()));
      return json({ code: itemCode(number), page: `${origin}${itemPath(number)}` }, 201);
    } catch (failure) {
      if (failure instanceof PracticeError) return json({ error: failure.message }, failure.status);
      console.error('Collection upload failed.', failure instanceof Error ? failure.name : 'UnknownError');
      return json({ error: 'server_error' }, 500);
    }
  }

  // /mcp
  const challenge = { 'WWW-Authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp", scope="${SCOPE}"` };
  const clientId = await authenticate(request, env, store);
  if (!clientId) return json({ error: 'invalid_token', error_description: 'Sign in to Weave to use this connector.' }, 401, challenge);
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'POST' });

  let payload: Rpc | Rpc[];
  try { payload = await request.json() as Rpc | Rpc[]; }
  catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
  const service = new PracticeService(db), context = { env, origin };
  if (Array.isArray(payload)) {
    const replies = (await Promise.all(payload.map(message => rpc(message, service, store, clientId, context)))).filter(Boolean);
    return replies.length ? json(replies) : new Response(null, { status: 202, headers: cors });
  }
  const reply = await rpc(payload, service, store, clientId, context);
  return reply ? json(reply) : new Response(null, { status: 202, headers: cors });
}
