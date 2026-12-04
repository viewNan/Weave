import { getCloudflareContext } from '@opennextjs/cloudflare';
import { OAuthError, OAuthStore } from '../../../../../features/mcp/oauth';
import type { PracticeDatabase } from '../../../../../features/practice/service';
import { requireSameOrigin } from '../../../../../features/recipes/server/auth';
import { RecipeError } from '../../../../../features/recipes/domain';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

/** Receives the approval form from /console/connect. Same-origin only, so another site cannot approve on the owner's behalf. */
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const params = Object.fromEntries(new URLSearchParams(await request.text()));
    const { env } = await getCloudflareContext({ async: true });
    const store = new OAuthStore(env.PUSH_SUBSCRIPTIONS_DB as unknown as PracticeDatabase);
    let location: string;
    if (params.decision === 'approve') location = await store.issueCode(params);
    else {
      const { redirectUri, state } = await store.authorization(params);
      const target = new URL(redirectUri);
      target.searchParams.set('error', 'access_denied');
      if (state) target.searchParams.set('state', state);
      location = target.toString();
    }
    return new Response(null, { status: 303, headers: { ...headers, Location: location } });
  } catch (error) {
    if (error instanceof RecipeError || error instanceof OAuthError) return Response.json({ error: error.message }, { status: error instanceof RecipeError ? error.status : 400, headers });
    console.error('MCP approval failed.', error instanceof Error ? error.name : 'UnknownError');
    return Response.json({ error: '暂时无法完成连接，请稍后重试。' }, { status: 503, headers });
  }
}
