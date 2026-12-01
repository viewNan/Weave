import { getCloudflareContext } from '@opennextjs/cloudflare';
import MorningBriefManager from '../../../features/morning-brief/ui/MorningBriefManager';

export const dynamic = 'force-dynamic';

export default async function MorningBriefConsolePage() {
  const { env } = await getCloudflareContext({ async: true });
  return <MorningBriefManager vapidPublicKey={env.VAPID_PUBLIC_KEY || null} />;
}
