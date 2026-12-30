import { getCloudflareContext } from '@opennextjs/cloudflare';
import { PracticeError } from '../../../../features/practice/domain';
import { requireSameOrigin } from '../../../../features/recipes/server/auth';
import { failure, headers, service } from './server';

export const dynamic = 'force-dynamic';
const MAX_BODY = 500_000;

/** The whole library without long texts; ?item=C0001 for one item in full; ?q= to search. */
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams, collection = await service(), query = params.get('q'), item = params.get('item');
    if (item) return Response.json({ item: await collection.get(item) }, { headers });
    if (query) return Response.json(await collection.search({ query, limit: 40 }), { headers });
    return Response.json({ ...await collection.list(), pictures: !!collection.images }, { headers });
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new PracticeError('需要 JSON 请求。', 415);
    if (Number(request.headers.get('content-length')) > MAX_BODY) throw new PracticeError('请求过大。', 413);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY) throw new PracticeError('请求过大。', 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(raw); } catch { throw new PracticeError('请求格式无效。'); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new PracticeError('请求格式无效。');
    // Filing by AI takes a while, so it goes on when the page is closed meanwhile.
    const work = (await service()).execute(body);
    (await getCloudflareContext({ async: true })).ctx.waitUntil(work.then(() => {}, () => {}));
    return Response.json(await work, { headers });
  } catch (error) { return failure(error); }
}
