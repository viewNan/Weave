import { getCloudflareContext } from '@opennextjs/cloudflare';
import { PracticeError } from '../../../../features/practice/domain';
import type { PracticeDatabase } from '../../../../features/practice/service';
import { MomentService } from '../../../../features/moments/service';
import { requireSameOrigin } from '../../../../features/recipes/server/auth';
import { RecipeError } from '../../../../features/recipes/domain';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
const MAX_BODY = 200_000;
async function service() {
  const { env } = await getCloudflareContext({ async: true });
  const db = env.PUSH_SUBSCRIPTIONS_DB as unknown as PracticeDatabase | undefined;
  if (!db) throw new PracticeError('数据服务暂不可用，请稍后重试。', 503);
  return new MomentService(db);
}
function failure(error: unknown) {
  if (error instanceof PracticeError || error instanceof RecipeError) return Response.json({ error: error.message }, { status: error.status, headers });
  // Only the error type is logged: a database message could quote what was written.
  console.error('Moments request failed.', error instanceof Error ? error.name : 'UnknownError');
  return Response.json({ error: '数据服务暂不可用，请稍后重试。' }, { status: 503, headers });
}
export async function GET() {
  try { return Response.json(await (await service()).list(), { headers }); } catch (error) { return failure(error); }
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
    return Response.json(await (await service()).execute(body), { headers });
  } catch (error) { return failure(error); }
}
