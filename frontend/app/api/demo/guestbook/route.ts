import { getCloudflareContext } from '@opennextjs/cloudflare';
import { visitorRoute } from '../../../../features/demo/guestbook-store.ts';

export const dynamic = 'force-dynamic';
async function handle(request: Request) { return visitorRoute(request, (await getCloudflareContext({ async: true })).env); }
export { handle as GET, handle as POST, handle as DELETE };
