import { cookies } from 'next/headers';
import { LanguageProvider } from '../shared/i18n/LanguageProvider';
import { isLanguage, languageCookie } from '../shared/i18n/messages';
import { DemoBadge } from '../components/DemoBadge';
import DemoTour from '../features/demo/ui/DemoTour';
import Guestbook from '../features/demo/ui/Guestbook';
import { demoMode } from '../shared/demo';
import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: demoMode ? 'Weave（デモ環境）' : 'Weave — A world of your own',
  ...(demoMode ? { robots: { index: false, follow: false } } : {}),
  description: demoMode ? '学んだこと、つくったもの、覚えておきたいことを集める小さな惑星。' : 'A little planet for everything you learn, build, and remember.',
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'Weave' },
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  const saved = (await cookies()).get(languageCookie)?.value, language = isLanguage(saved) ? saved : demoMode ? 'ja' : 'en';
  // The Console's palette script marks <html> before React starts, hence suppressHydrationWarning.
  return <html suppressHydrationWarning lang={language} className={demoMode ? 'demo-site' : undefined}><body><LanguageProvider initial={language}>{demoMode && <DemoBadge />}{children}{demoMode && <DemoTour />}{demoMode && <Guestbook />}</LanguageProvider></body></html>;
}
