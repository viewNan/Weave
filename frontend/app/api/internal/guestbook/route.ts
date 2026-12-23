import { getCloudflareContext } from '@opennextjs/cloudflare';
import { ownerRoute } from '../../../../features/demo/guestbook-store.ts';

export const dynamic = 'force-dynamic';
async function handle(request: Request) { return ownerRoute(request, (await getCloudflareContext({ async: true })).env); }
export { handle as GET, handle as DELETE };
