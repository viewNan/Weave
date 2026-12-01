import '../console/console.css';
import type { Metadata } from 'next';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { D1MorningBriefRepository } from '../../features/morning-brief/infrastructure/d1-morning-brief-repository';
import PublicBrief from '../../features/morning-brief/ui/PublicBrief';

// Public and read-only. Editing, generation and pushing stay behind sign-in.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Weave · Morning Brief', robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date } = await searchParams;
  const { env } = await getCloudflareContext({ async: true });
  const briefs = env.PUSH_SUBSCRIPTIONS_DB ? await new D1MorningBriefRepository(env.PUSH_SUBSCRIPTIONS_DB).history(7) : [];
  const found = briefs.find(brief => brief.date === date) ?? briefs[0];
  // Only display fields are sent to the browser.
  const brief = found ? {
    date: found.date, title: found.title, speechText: found.speechText,
    sources: found.items.map(item => ({ headline: item.headline, urls: item.sourceUrls ?? [] })),
  } : null;
  return <PublicBrief brief={brief} dates={briefs.map(item => item.date)} vapidPublicKey={env.VAPID_PUBLIC_KEY || null} />;
}
