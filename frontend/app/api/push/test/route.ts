import { RecipeError } from '../../../../features/recipes/domain';
import { requireSameOrigin } from '../../../../features/recipes/server/auth';
import { createPushService } from '../../../../features/push/services/create-push-service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const { endpoint } = await request.json();
    if (typeof endpoint !== 'string') throw new Error('A PushSubscription endpoint is required.');
    const result = await (await createPushService()).sendTest(endpoint);
    const { accepted, providerStatus } = result;
    return Response.json({ accepted, providerStatus }, { status: accepted ? 200 : 502 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Unable to send notification.' }, { status: error instanceof RecipeError ? error.status : 400 });
  }
}
