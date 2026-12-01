import { RecipeError } from '../../../features/recipes/domain';
import { requireSameOrigin } from '../../../features/recipes/server/auth';
import { createPushService } from '../../../features/push/services/create-push-service';

export const dynamic = 'force-dynamic';

// Public, no sign-in: the device is saved as brief-only and never receives other notifications.
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const subscription = await request.json();
    await (await createPushService()).subscribe({
      endpoint: subscription.endpoint,
      p256dh: subscription.keys?.p256dh,
      auth: subscription.keys?.auth,
    }, 'brief');
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Unable to save subscription.' }, { status: error instanceof RecipeError ? error.status : 400 });
  }
}
