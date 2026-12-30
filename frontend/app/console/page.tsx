'use client';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { ClipboardCheck, FolderHeart, Play, Sun, UtensilsCrossed, type LucideIcon } from 'lucide-react';
import DemoGuide from '../../features/demo/ui/DemoGuide';
import { getLibrary, type Library } from '../../features/collection/ui/client';
import { itemPath } from '../../features/collection/domain';
import { Picture } from '../../features/collection/ui/lists';
import { daysBetween, practicedToday, type Dashboard } from '../../features/practice/domain';
import { GoalBar } from '../../features/practice/ui/PracticeViews';
import type { DailyRecommendation, MealLog } from '../../features/recipes/domain';
import { recipeRequest } from '../../features/recipes/ui/client';
import { demoMode, shownInBuild } from '../../shared/demo';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { unreachable } from '../../shared/network';

type Brief = { date: string; title: string; items?: { eventKey: string; headline: string }[] };
async function read<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { 'x-weave-client': 'admin' }, cache: 'no-store' }).catch(unreachable);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error('数据服务暂不可用，请稍后重试。');
  return result;
}
/** The question sets last chosen on the practice page, so both pages count the same questions. */
function practiceUrl() {
  let sets = ''; try { sets = localStorage.getItem('practice-sets') ?? ''; } catch { /* Without storage the server picks the first set. */ }
  return `/api/internal/practice${sets ? `?setIds=${sets.split(',').map(encodeURIComponent).join(',')}` : ''}`;
}
const practice = () => read<Dashboard>(practiceUrl()).catch(() => read<Dashboard>('/api/internal/practice'));
const brief = async () => (await read<{ briefs: Brief[] }>('/api/internal/morning-brief/history?limit=1')).briefs[0] ?? null;
const menu = () => recipeRequest<{ daily: DailyRecommendation | null; meal: MealLog | null }>('/daily');

const plainLink = 'rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const quiet = 'text-sm text-muted-foreground';

/** One part of the day: its name on the left, what it holds today on the right. Each part loads and fails by itself. */
function Part<T>({ href, name, icon: Icon, load, children }: { href: string; name: string; icon: LucideIcon; load: () => Promise<T>; children: (data: T) => ReactNode }) {
  const { t } = useLanguage(), [state, setState] = useState<{ data?: T; error?: string }>({});
  useEffect(() => { let here = true; load().then(data => { if (here) setState({ data }); }, (failure: Error) => { if (here) setState({ error: failure.message }); }); return () => { here = false; }; }, [load]);
  return <section className="grid gap-x-8 gap-y-3 border-t px-4 py-6 sm:px-8 md:grid-cols-[9.5rem_minmax(0,1fr)]">
    <h2 className="text-sm font-medium text-muted-foreground"><Link href={href} className={`inline-flex items-center gap-2 hover:text-foreground ${plainLink}`}><Icon size={16} aria-hidden="true"/>{t(name)}</Link></h2>
    <div className="min-h-6 min-w-0">{state.error ? <p role="alert" className={quiet}>{t(state.error)}</p> : state.data === undefined ? <p className={quiet}>{t('加载中…')}</p> : children(state.data)}</div>
  </section>;
}

export default function ConsoleOverview() {
  const { t, language } = useLanguage(), [today, setToday] = useState<Date | null>(null);
  useEffect(() => { setToday(new Date()); }, []); // The server does not know the visitor's date.
  return <div className="mx-auto w-full max-w-4xl pb-16">
    <h1 className="m-0 min-h-[2.5rem] px-4 pb-6 pt-8 font-sans text-[28px] font-semibold leading-tight tracking-tight sm:px-8 sm:pt-12">{today?.toLocaleDateString(language, { month: 'long', day: 'numeric', weekday: 'long' }) ?? ' '}</h1>
    {demoMode && <div className="px-4 pb-6 sm:px-8"><DemoGuide /></div>}
    <Part href="/console/practice" name="练习清单" icon={ClipboardCheck} load={practice}>{data => <PracticeToday data={data}/>}</Part>
    {shownInBuild('/console/morning-brief') && <Part href="/console/morning-brief" name="Morning Brief" icon={Sun} load={brief}>{data => !data ? <p className={quiet}>{t('今天的晨报还没有生成')}</p> : <>
      <p className="text-lg font-semibold leading-snug"><Link href="/console/morning-brief" className={plainLink}>{data.title}</Link></p>
      <p className="mt-1 text-[13px] tabular-nums text-muted-foreground">{data.date}</p>
      {!!data.items?.length && <ul className="mt-3 space-y-1.5 text-sm">{data.items.slice(0, 4).map(item => <li key={item.eventKey} className="truncate">{item.headline}</li>)}</ul>}
    </>}</Part>}
    <Part href="/console/eat/daily" name="Eat" icon={UtensilsCrossed} load={menu}>{({ daily, meal }) => { const dish = daily?.candidates[daily.selectedIndex];
      return <><p className={dish || meal ? 'text-lg font-semibold leading-snug' : quiet}><Link href="/console/eat/daily" className={plainLink}>{meal?.name ?? dish?.title ?? t('今天还没有推荐')}</Link></p>
        {meal ? <p className="mt-1 text-[13px] text-muted-foreground">{t('今天已记录')}</p> : dish && <p className="mt-1 text-[13px] text-muted-foreground">{[dish.cuisine, `${dish.minutes} ${t('分钟')}`].join('、')}</p>}</>; }}</Part>
    {shownInBuild('/console/collection') && <Part href="/console/collection" name="收集" icon={FolderHeart} load={getLibrary}>{data => <Recent library={data}/>}</Part>}
  </div>;
}

function PracticeToday({ data }: { data: Dashboard }) {
  const { t } = useLanguage(), done = practicedToday(data);
  const interviews = data.interviews.filter(interview => !interview.archived && interview.day >= data.day).sort((a, b) => a.day.localeCompare(b.day)).slice(0, 3);
  return <>
    <div className="flex items-center gap-4"><div className="min-w-0 flex-1"><p className="flex items-baseline gap-2"><span className="text-[32px] font-semibold leading-none tracking-tight tabular-nums">{done}</span><span className={quiet}>{t('今日目标 {0}/{1}', done, data.dailyGoal)}</span></p><GoalBar done={done} goal={data.dailyGoal} className="mt-3 block max-w-sm"/></div>
      <Link href="/console/practice" className="inline-flex h-10 shrink-0 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"><Play size={15} aria-hidden="true"/>{t('去练习')}</Link></div>
    {!!interviews.length && <ul className="mt-5 divide-y border-y">{interviews.map(interview => { const days = daysBetween(data.day, interview.day);
      return <li key={interview.id} className="flex items-baseline gap-4 py-2.5"><span title={interview.day} className={`w-20 shrink-0 text-sm font-semibold tabular-nums ${days <= 2 ? 'text-red-600' : ''}`}>{days === 0 ? t('今天') : t('{0} 天后', days)}</span><span className="min-w-0 truncate text-sm font-medium">{interview.company}</span><span className="ml-auto max-w-[45%] shrink-0 truncate text-[13px] text-muted-foreground">{interview.stage || t('面试')}</span></li>; })}</ul>}
  </>;
}

function Recent({ library }: { library: Library }) {
  const { t } = useLanguage(), items = library.items.filter(item => !item.archived).slice(0, 4);
  if (!items.length) return <p className={quiet}>{t('还没有内容。把链接、图片或文字贴到这里，AI 会整理好。')}</p>;
  return <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">{items.map(item => <li key={item.number} className="min-w-0"><Link href={itemPath(item.number)} className={`block text-[13px] ${plainLink}`}><Picture item={item} className="mb-1.5 aspect-[4/3] w-full"/><span className="line-clamp-2">{item.title}</span></Link></li>)}</ul>;
}
