import { getCloudflareContext } from '@opennextjs/cloudflare';
import { testAlertRoute } from '../../../../../features/alerts/test-route.ts';

export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  return testAlertRoute(request, env);
}
