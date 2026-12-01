'use client';
import { LanguageSwitcher, useLanguage } from '../../../shared/i18n/LanguageProvider';
import { Badge } from '../../../components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/card';
import BriefSubscribe from './BriefSubscribe';

export type PublicBriefData = { date: string; title: string; speechText: string; sources: Array<{ headline: string; urls: string[] }> };

export default function PublicBrief({ brief, dates, vapidPublicKey }: { brief: PublicBriefData | null; dates: string[]; vapidPublicKey: string | null }) {
  const { t } = useLanguage();
  return <div className="console-root"><main>
    <div className="mx-auto w-full max-w-3xl select-text space-y-6 p-6 md:p-10">
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-3"><h1 className="text-3xl font-semibold tracking-tight">{t('全球晨报')}</h1><LanguageSwitcher /></div>
        <nav className="flex flex-wrap gap-2" aria-label={t('最近的晨报')}>
          {dates.map(date => <a key={date} href={`/morning-brief?date=${date}`} aria-current={date === brief?.date ? 'page' : undefined}><Badge variant={date === brief?.date ? 'default' : 'outline'}>{date}</Badge></a>)}
        </nav>
      </header>
      <BriefSubscribe vapidPublicKey={vapidPublicKey} />
      {!brief ? <p className="text-muted-foreground">{t('还没有可以查看的晨报。')}</p> : <>
        <Card>
          <CardHeader><CardTitle className="leading-snug">{brief.title}</CardTitle></CardHeader>
          <CardContent><p className="whitespace-pre-wrap break-words text-base leading-8">{brief.speechText}</p></CardContent>
        </Card>
        {brief.sources.length > 0 && <Card>
          <CardHeader><CardTitle className="text-lg">{t('新闻来源')}</CardTitle></CardHeader>
          <CardContent><ul className="space-y-3 text-sm">{brief.sources.map(item => <li key={item.headline}>
            <p className="font-medium">{item.headline}</p>
            {item.urls.map(url => <a key={url} className="block break-all text-muted-foreground underline" href={url} target="_blank" rel="noreferrer">{new URL(url).hostname}</a>)}
          </li>)}</ul></CardContent>
        </Card>}
      </>}
      <p className="text-sm text-muted-foreground"><a className="underline" href="/console/morning-brief">{t('管理晨报（需要登录）')}</a></p>
    </div>
  </main></div>;
}
