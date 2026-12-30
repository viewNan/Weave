import { getCloudflareContext } from '@opennextjs/cloudflare';
import { createCollectionService } from '../../../../features/collection/env';
import { PracticeError } from '../../../../features/practice/domain';
import { RecipeError } from '../../../../features/recipes/domain';

export const headers = { 'Cache-Control': 'private, no-store' };
export async function service() {
  const { env } = await getCloudflareContext({ async: true });
  if (!env.PUSH_SUBSCRIPTIONS_DB) throw new PracticeError('数据服务暂不可用，请稍后重试。', 503);
  return createCollectionService(env);
}
export function failure(error: unknown) {
  if (error instanceof PracticeError || error instanceof RecipeError) return Response.json({ error: error.message }, { status: error.status, headers });
  console.error('Collection request failed.', error instanceof Error ? error.name : 'UnknownError');
  return Response.json({ error: '数据服务暂不可用，请稍后重试。' }, { status: 503, headers });
}
