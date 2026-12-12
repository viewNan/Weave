import { getCloudflareContext } from '@opennextjs/cloudflare';
import { identifier, PracticeError } from '../../../../../features/practice/domain';
import { PracticeService, type PracticeDatabase } from '../../../../../features/practice/service';
import { evaluateDrillAudio } from '../../../../../features/practice/evaluate';
import { requireSameOrigin } from '../../../../../features/recipes/server/auth';
import { RecipeError } from '../../../../../features/recipes/domain';
import { demoEvaluation } from '../../../../../features/demo/evaluation';
import { demoMode } from '../../../../../shared/demo';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    if (Number(request.headers.get('content-length')) > 12 * 1024 * 1024) throw new PracticeError('请求过大。', 413);
    let form: FormData;
    try { form = await request.formData(); } catch { throw new PracticeError('请求格式无效。'); }
    const audio = form.get('audio'), rawId = form.get('itemId'), rawVariant = form.get('variantId');
    if (!(audio instanceof Blob)) throw new PracticeError('请提供录音。');
    const itemId = identifier(rawId);
    const { env } = await getCloudflareContext({ async: true });
    const db = env.PUSH_SUBSCRIPTIONS_DB as unknown as PracticeDatabase | undefined;
    if (!db) throw new PracticeError('数据服务暂不可用，请稍后重试。', 503);
    const item = await new PracticeService(db).evaluationItem(itemId, rawVariant ? identifier(rawVariant) : null);
    // The company demo never sends recordings to an AI service.
    if (demoMode) return Response.json(demoEvaluation(item), { headers });
    const apiKey = (env as Record<string, unknown>).OPENAI_API_KEY as string | undefined;
    return Response.json(await evaluateDrillAudio(apiKey, { audio, mimeType: audio.type, prompt: item.prompt, outline: item.outline, script: item.script, questionType: item.question_type }), { headers });
  } catch (error) {
    if (error instanceof PracticeError || error instanceof RecipeError) return Response.json({ error: error.message }, { status: error.status, headers });
    console.error('Practice evaluation failed.', error instanceof Error ? error.name : 'UnknownError');
    return Response.json({ error: 'AI 点评服务暂不可用，请重试。' }, { status: 502, headers });
  }
}
