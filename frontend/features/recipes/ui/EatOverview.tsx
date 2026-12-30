'use client';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/ui/button';
import type { DailyRecommendation, MealLog, Recipe } from '../domain';
import { recipeRequest } from './client';
type Overview = { daily: DailyRecommendation|null; meal: MealLog|null; recipes:Recipe[] };
export default function EatOverview() {
  const { t } = useLanguage();

  const [data,setData]=useState<Overview|null>(null),[error,setError]=useState('');
  async function load(){setError('');try{setData(await recipeRequest<Overview>('/daily'));}catch(e){setError((e as Error).message);}}
  useEffect(()=>{void load();},[]);
  const today=data?.daily?.candidates[data.daily.selectedIndex];
  const row = 'grid min-h-16 gap-x-6 gap-y-1 px-4 py-5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:items-baseline sm:px-8';
  return <div className="mx-auto w-full max-w-4xl pb-16"><h1 className="m-0 px-4 pb-6 pt-8 font-sans text-[28px] font-semibold leading-tight tracking-tight sm:px-8 sm:pt-12">{t("今天吃什么")}</h1>
    {error&&<div role="alert" className="flex items-center gap-3 border-t px-4 py-4 text-sm sm:px-8"><p className="text-destructive">{t(error)}</p><Button variant="outline" onClick={()=>void load()}>{t("重新加载")}</Button></div>}
    {!data&&!error&&<p className="border-t px-4 py-4 text-sm text-muted-foreground sm:px-8">{t("正在读取…")}</p>}
    {data&&<div className="divide-y border-y">
      <Link className={row} href="/console/eat/daily"><span className="text-sm text-muted-foreground">{t("每日菜单推荐")}</span><span className="text-lg font-semibold">{today?.title||t("今天还没有推荐")}</span><span className="text-sm text-muted-foreground">{data.meal ? t("实际吃了：{0}", data.meal.name) : t("今天还没有用餐记录。")}</span></Link>
      <Link className={row} href="/console/eat/my-recipes"><span className="text-sm text-muted-foreground">{t("我的食谱")}</span><span className="text-lg font-semibold tabular-nums">{data.recipes.length} {t("道食谱")}</span><span className="max-w-80 truncate text-sm text-muted-foreground">{data.recipes.slice(0,3).map(recipe=>recipe.title).join('、')}</span></Link></div>}
  </div>;
}
