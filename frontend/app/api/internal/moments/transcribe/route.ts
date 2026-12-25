import { getCloudflareContext } from '@opennextjs/cloudflare';
import { PracticeError } from '../../../../../features/practice/domain';
import { transcribeMoment } from '../../../../../features/moments/transcribe';
import { requireSameOrigin } from '../../../../../features/recipes/server/auth';
import { RecipeError } from '../../../../../features/recipes/domain';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
/** Turns one recording into text. Neither the recording nor the text is stored here. */
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    if (Number(request.headers.get('content-length')) > 12 * 1024 * 1024) throw new PracticeError('请求过大。', 413);
    let form: FormData;
    try { form = await request.formData(); } catch { throw new PracticeError('请求格式无效。'); }
    const audio = form.get('audio');
    if (!(audio instanceof Blob)) throw new PracticeError('请提供录音。');
    const { env } = await getCloudflareContext({ async: true });
    return Response.json(await transcribeMoment((env as Record<string, unknown>).OPENAI_API_KEY as string | undefined, audio), { headers });
  } catch (error) {
    if (error instanceof PracticeError || error instanceof RecipeError) return Response.json({ error: error.message }, { status: error.status, headers });
    console.error('Moments transcription failed.', error instanceof Error ? error.name : 'UnknownError');
    return Response.json({ error: '没转成文字，再试一次？' }, { status: 502, headers });
  }
}
