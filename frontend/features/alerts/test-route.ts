import { requireSameOrigin } from '../recipes/server/auth.ts';
import { RecipeError } from '../recipes/domain.ts';
import { demoGate, isDemoWorker, type DemoEnv } from '../demo/gate.ts';
import { missingAlertConfig, safeGmailError, sendTestAlert } from './alert-service.ts';

export async function testAlertRoute(request: Request, env: CloudflareEnv & DemoEnv, fetcher: typeof fetch = fetch) {
  const headers = { 'Cache-Control': 'private, no-store' };
  try { requireSameOrigin(request); }
  catch (error) { return Response.json({ error: error instanceof RecipeError ? error.message : 'Forbidden' }, { status: 403, headers }); }
  if (isDemoWorker(env)) {
    const rejection = demoGate(request);
    if (rejection) return rejection;
  }
  const missing = missingAlertConfig(env);
  if (missing.length) return Response.json({ error: `Gmail 提醒未配置：缺少 ${missing.join(', ')}`, errorKey: 'Gmail 提醒未配置：缺少 {0}', detail: missing.join(', ') }, { status: 503, headers });
  try {
    await sendTestAlert(env, fetcher);
    return Response.json({ sent: true }, { headers });
  } catch (error) {
    const detail = safeGmailError(error);
    return Response.json({ error: `测试邮件发送失败（${detail}）`, errorKey: '测试邮件发送失败（{0}）', detail }, { status: 502, headers });
  }
}
