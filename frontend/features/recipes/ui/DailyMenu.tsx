'use client';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Star } from 'lucide-react';
import { PageActions } from '../../../components/PageActions';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import type { DailyRecommendation, MealLog, MealInput, Recipe } from '../domain';
import { recipeRequest } from './client';

type Snapshot = { date: string; daily: DailyRecommendation | null; meal: MealLog | null; recentMeals: MealLog[]; recipes: Recipe[]; generation: { status: string; attempts: number } | null };
type Editor = { mode: 'edit' | 'replace' | 'create'; target: MealLog | null; name: string; recipeId: string };
const sources = { recommended: '来自推荐', library: '来自食谱库', freeform: '自由记录' };

export default function DailyMenu() {
  const { t } = useLanguage();

  const [data, setData] = useState<Snapshot | null>(null), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [editor, setEditor] = useState<Editor | null>(null);
  const inFlight = useRef(false);
  const load = async () => setData(await recipeRequest<Snapshot>('/daily'));
  useEffect(() => { load().catch(e => setError(e.message)); }, []);
  async function run(action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try { await action(); await load(); }
    catch (e) { setError((e as Error).message); await load().catch(() => {}); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const daily = data?.daily, selected = daily?.candidates[daily.selectedIndex], meal = data?.meal;
  const identity = (item: MealLog) => ({ date: item.date, id: item.id, revision: item.revision });
  async function recordRecommended() {
    if (!data || !daily) return;
    if (meal && !window.confirm(t("将「{0}」替换为「{1}」？原评分会清除。", meal.name, selected?.title))) return;
    await run(async () => {
      const input: MealInput = { source: 'recommended', candidateIndex: daily.selectedIndex };
      await recipeRequest('/daily/meal', meal ? 'PATCH' : 'POST', meal ? { ...identity(meal), ...input, mode: 'replace' } : { date: data.date, ...input });
      setEditor(null);
    });
  }
  async function saveEditor() {
    if (!data || !editor) return;
    if (editor.mode === 'replace' && !window.confirm(t("确认替换这条饮食记录并清除原评分？"))) return;
    await run(async () => {
      const input: MealInput = editor.mode !== 'edit' && editor.recipeId ? { source: 'library', recipeId: editor.recipeId } : { source: 'freeform', name: editor.name };
      await recipeRequest('/daily/meal', editor.target ? 'PATCH' : 'POST', editor.target ? { ...identity(editor.target), ...input, mode: editor.mode } : { date: data.date, ...input });
      setEditor(null);
    });
  }
  function clear(item: MealLog) {
    if (window.confirm(t("清除 {0} 的「{1}」？它将不再参与以后推荐。", item.date, item.name))) void run(async () => {
      await recipeRequest('/daily/meal', 'DELETE', identity(item)); setEditor(null);
    });
  }
  function rating(item: MealLog) {
    return <div className="flex flex-wrap items-center" role="group" aria-label={t("{0}的用餐评分", item.name)}>
      {[1, 2, 3, 4, 5].map(value => <Button key={value} type="button" size="icon" variant="ghost" className="-ml-1.5 mr-1.5 md:!w-7" disabled={busy}
        aria-label={t("{0} 分", value)} aria-pressed={item.rating === value}
        onClick={() => void run(async () => { await recipeRequest('/daily/feedback', 'POST', { ...identity(item), rating: value }); })}>
        <Star size={20} className={value <= (item.rating || 0) ? 'text-amber-500' : 'text-muted-foreground'} fill={value <= (item.rating || 0) ? 'currentColor' : 'none'} />
      </Button>)}
      <span className="ml-2 text-sm text-muted-foreground">{item.rating ? `${item.rating} / 5` : t("未评分")}</span>
      {item.rating !== null && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(async () => { await recipeRequest('/daily/feedback', 'POST', { ...identity(item), rating: null }); })}>{t("清除评分")}</Button>}
    </div>;
  }
  function actions(item: MealLog) {
    return <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditor({ mode: 'edit', target: item, name: item.name, recipeId: '' })}>{t("修正文字")}</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditor({ mode: 'replace', target: item, name: '', recipeId: '' })}>{t("换成另一顿")}</Button>
      <Button size="sm" variant="outline" className="text-destructive" disabled={busy} onClick={() => clear(item)}>{t("清除记录")}</Button>
    </div>;
  }
  const pick = (index: number) => void run(async () => { await recipeRequest('/daily', 'PATCH', { date: daily!.date, selectedIndex: index }); });
  return <div aria-busy={busy}><h1 className="sr-only">{t("每日菜单推荐")}</h1>
    <PageActions><Button variant="ghost" size="icon" disabled={busy} aria-label={t("刷新")} title={t("刷新")} onClick={() => void run(async () => { setEditor(null); })}><RefreshCw size={16}/></Button></PageActions>
    {error && <p role="alert" className="border-b bg-destructive/5 px-4 py-2.5 text-sm text-destructive sm:px-8">{t(error)}</p>}
    {!data ? <p className="px-4 py-6 text-sm text-muted-foreground sm:px-8">{error ? t("加载失败，请点击刷新重试。") : t("正在读取菜单和饮食记录…")}</p> : <div className="lg:grid lg:min-h-[calc(100svh-57px)] lg:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="min-w-0 px-4 py-7 sm:px-8 sm:py-10"><div className="mx-auto max-w-[42rem]">
        <p className="text-sm tabular-nums text-muted-foreground">{t("今日推荐 ·")} {data.date}</p>
        {!daily ? <><h2 className="mt-2 text-[26px] font-semibold leading-snug tracking-tight">{t("今天还没有推荐")}</h2>
          <p className="mb-5 mt-3 text-sm leading-6 text-muted-foreground">{data.generation ? t("上次生成尚未完成或未成功。可以先记录用餐；稍后刷新或手动重试。") : t("生成三道候选，再决定今天吃什么。也可以直接记录实际用餐。")}</p>
          <Button disabled={busy || (data.generation?.attempts ?? 0) >= 3} onClick={() => void run(async () => { await recipeRequest('/daily', 'POST', { retry: Boolean(data.generation) }); })}>
            {busy ? t("正在处理…") : data.generation ? t("重试生成推荐") : t("生成今日推荐")}</Button>
          {(data.generation?.attempts ?? 0) >= 3 && <p className="mt-3 text-sm text-muted-foreground">{t("今天已尝试3次，请明天再试。")}</p>}</> : <>
          <h2 className="mt-2 text-[30px] font-semibold leading-tight tracking-tight">{selected?.title}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{[selected?.cuisine, `${selected?.minutes} ${t("分钟")}`, selected?.difficulty].filter(Boolean).join('、')}</p>
          {daily.origin === 'legacy' && <p className="mt-3 text-sm text-muted-foreground">{t("这是旧版保存的推荐，无法确认其生成来源。")}</p>}
          <p className="mt-5 leading-7">{selected?.reason}</p>
          <div className="mt-6 flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void recordRecommended()}>{t("记为今天吃的")}</Button>
            <Button variant="outline" disabled={busy} onClick={() => pick((daily.selectedIndex + 1) % 3)}>{t("换一个")}</Button></div>
          <section aria-label={t("其他候选")} className="mt-9 border-t"><h3 className="pt-4 text-sm font-semibold">{t("其他候选")}</h3><ul className="divide-y">{daily.candidates.map((item, index) => index === daily.selectedIndex ? null : <li key={index} className="flex items-center gap-4 py-3"><div className="min-w-0 flex-1"><p className="truncate font-medium">{item.title}</p><p className="mt-0.5 text-[13px] text-muted-foreground">{item.cuisine}、{item.minutes} {t("分钟")}</p></div>
            <Button variant="outline" className="shrink-0" disabled={busy} onClick={() => pick(index)}>{t("选这个")}</Button></li>)}</ul></section>
          {selected?.markdown ? <details open className="border-t py-4"><summary className="cursor-pointer text-sm font-semibold">{t("查看材料与做法")}</summary><pre className="mt-3 whitespace-pre-wrap font-sans text-[15px] leading-8">{selected.markdown}</pre></details> : <p className="border-t py-4 text-sm text-muted-foreground">{t("这条旧推荐没有保存做法。")}</p>}
        </>}
      </div></div>
      <aside className="border-t lg:border-l lg:border-t-0">
        <section className="space-y-3 border-b px-4 py-6 sm:px-8 lg:px-5"><h2 className="text-sm font-semibold">{t("今天吃了什么？")}</h2>
          {meal ? <><p className="text-lg font-semibold leading-snug">{meal.name}</p><p className="text-[13px] text-muted-foreground">{t(sources[meal.source])}</p>{rating(meal)}{actions(meal)}</> : <><p className="text-[13px] leading-5 text-muted-foreground">{t("每天记录一顿主餐，没有推荐也可以记录。")}</p><Button variant="outline" disabled={busy} onClick={() => setEditor({ mode: 'create', target: null, name: '', recipeId: '' })}>{t("记录这顿饭")}</Button></>}
        </section>
        {editor && <section className="border-b bg-muted px-4 py-6 sm:px-8 lg:px-5"><h2 className="text-sm font-semibold">{editor.target?.date || data.date} · {editor.mode === 'edit' ? t("修正文字") : editor.mode === 'replace' ? t("换成另一顿") : t("记录用餐")}</h2>
          <p className="mb-3 mt-1 text-[13px] leading-5 text-muted-foreground">{editor.mode === 'edit' ? t("用于修正错字，保留原来源和评分。换了一道菜请用“换成另一顿”。") : t("保存实际吃过的内容；替换已有记录会清除原评分。")}</p>
          <form className="space-y-3" onSubmit={event => { event.preventDefault(); void saveEditor(); }}>
            {editor.mode !== 'edit' && <select className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm md:h-8" aria-label={t("从食谱库选择")} disabled={busy} value={editor.recipeId} onChange={e => setEditor({ ...editor, recipeId: e.target.value })}><option value="">{t("自己填写")}</option>{data.recipes.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select>}
            {!editor.recipeId && <Input aria-label={t("实际用餐内容")} autoFocus maxLength={120} required disabled={busy} value={editor.name} onChange={e => setEditor({ ...editor, name: e.target.value })} placeholder={t("例如：外食 · 拉面")} />}
            <div className="flex gap-2"><Button disabled={busy || (!editor.recipeId && !editor.name.trim())}>{busy ? t("保存中…") : t("保存")}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setEditor(null)}>{t("取消")}</Button></div>
          </form></section>}
        <section className="px-4 py-6 sm:px-8 lg:px-5"><h2 className="text-sm font-semibold">{t("最近吃过（最近 30 条）")}</h2>
          <p className="mt-1 text-[13px] leading-5 text-muted-foreground">{t("推荐会参考最近 90 天的记录和评分。修改后，下次生成时生效。")}</p>
          {!data.recentMeals.length ? <p className="mt-4 text-sm text-muted-foreground">{t("还没有饮食记录。")}</p> : <ul className="mt-2 divide-y">{data.recentMeals.map(item => <li key={`${item.id}-${item.revision}`}><details><summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 text-sm md:min-h-9"><span className="shrink-0 tabular-nums text-muted-foreground">{item.date.slice(5).replace('-', '/')}</span><span className="min-w-0 flex-1 truncate">{item.name}</span>{item.rating && <span className="flex shrink-0 items-center gap-1 tabular-nums text-muted-foreground"><Star size={13} className="text-amber-500" fill="currentColor" aria-hidden="true"/>{item.rating}</span>}</summary><div className="space-y-2 pb-4"><p className="text-[13px] text-muted-foreground">{t(sources[item.source])}</p>{rating(item)}{actions(item)}</div></details></li>)}</ul>}
        </section>
      </aside>
    </div>}
  </div>;
}
