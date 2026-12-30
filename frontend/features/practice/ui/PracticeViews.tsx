'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, Circle, Star, Triangle, X, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Checkbox } from '../../../components/ui/checkbox';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { displayName, displayCode, fluentProgress, PASS_COUNT, type PracticeGroup, ratingLabels, ratings, type Rating, type PracticeItem } from '../domain';

export const ratingIcons = { fluent: Circle, shaky: Triangle, unknown: X };
export const ratingColors = { fluent: 'text-emerald-700', shaky: 'text-amber-700', unknown: 'text-red-600' };
export const selectStyle = 'h-10 min-w-0 rounded-md border border-input bg-background px-3 md:h-8 md:px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function ProgressDots({ item }: { item: PracticeItem }) {
  const { t } = useLanguage(), { filled } = fluentProgress(item);
  return <span role="img" aria-label={t('流畅进度 {0} / {1}', filled, PASS_COUNT)} title={t('流畅进度 {0} / {1}', filled, PASS_COUNT)} className="inline-flex shrink-0 gap-1">
    {Array.from({ length: PASS_COUNT }, (_, index) => <span key={index} className={`h-2 w-2 rounded-full ${index < filled ? 'bg-primary' : 'bg-border'}`}/>)}
  </span>;
}

/** Today's answers against the daily goal. The number beside it says the same in words. */
export function GoalBar({ done, goal, className = 'hidden w-20 sm:block' }: { done: number; goal: number; className?: string }) {
  return <span aria-hidden="true" className={`h-1 overflow-hidden rounded-full bg-border ${className}`}><span className={`block h-full ${done >= goal ? 'bg-emerald-700' : 'bg-primary'}`} style={{ width: `${Math.min(100, goal ? done / goal * 100 : 100)}%` }}/></span>;
}

export function StarButton({ item, busy, onStar, className = '' }: { item: PracticeItem; busy: boolean; onStar: (item: PracticeItem) => void; className?: string }) {
  const { t } = useLanguage();
  return <Button type="button" variant="ghost" size="icon" className={`h-11 w-11 shrink-0 p-0 ${className}`} aria-label={t('星标：{0}', item.prompt)} aria-pressed={!!item.starred} disabled={busy} onClick={() => onStar(item)}><Star size={20} className={item.starred ? 'fill-amber-400 text-amber-500' : 'text-muted-foreground'}/></Button>;
}

export function PracticeList({ items, groups, busy, selected, onOpen, onStar, onRate, searching }: {
  items: PracticeItem[]; groups: PracticeGroup[]; busy: boolean; selected: Set<string> | null;
  onOpen: (id: string) => void; onStar: (item: PracticeItem) => void; onRate: (item: PracticeItem, rating: Rating) => void; searching: boolean;
}) {
  const { t } = useLanguage(), [collapsed, setCollapsed] = useState<string[]>([]), [active, setActive] = useState<string | null>(null);
  useEffect(() => { try { const value = JSON.parse(localStorage.getItem('practice-collapsed') ?? '[]'); if (Array.isArray(value) && value.every(id => typeof id === 'string')) setCollapsed(value); } catch {} }, []);
  const change = (ids: string[]) => { setCollapsed(ids); try { localStorage.setItem('practice-collapsed', JSON.stringify(ids)); } catch {} };
  const shown = groups.filter(group => items.some(item => item.group_id === group.id));
  const allClosed = shown.every(group => collapsed.includes(group.id));
  return <div className="border-b">
    {shown.map((group, index) => {
      const grouped = items.filter(item => item.group_id === group.id), closed = !searching && collapsed.includes(group.id);
      return <section key={group.id} aria-label={displayName(group.name, t)} className="border-b last:border-b-0">
        <div className="sticky top-[57px] z-[5] flex items-center border-b bg-muted md:top-[43px]"><button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-4 md:min-h-9 text-left" aria-expanded={!closed} aria-controls={`practice-group-${group.id}`} onClick={() => { if (!searching) change(closed ? collapsed.filter(id => id !== group.id) : [...collapsed, group.id]); }}><ChevronDown size={14} className={`shrink-0 transition-transform ${closed ? '-rotate-90' : ''}`}/><h2 className="min-w-0 break-words text-sm font-semibold">{displayName(group.name, t)}</h2><span className="text-[13px] tabular-nums text-muted-foreground">{grouped.length}</span></button>
          {index === 0 && <Button variant="ghost" size="icon" className="mr-2 h-8 w-8 text-muted-foreground" aria-label={t(allClosed ? '全部展开' : '全部折叠')} title={t(allClosed ? '全部展开' : '全部折叠')} disabled={searching} onClick={() => change(allClosed ? collapsed.filter(id => !shown.some(group => group.id === id)) : [...new Set([...collapsed, ...shown.map(group => group.id)])])}>{allClosed ? <ChevronsUpDown size={15}/> : <ChevronsDownUp size={15}/>}</Button>}</div>
        <ul id={`practice-group-${group.id}`} hidden={closed} className="divide-y">{grouped.map(item => {
          const controls = !selected && active === item.id;
          return <li key={item.id} className="flex items-center gap-1 pr-2 hover:bg-muted" onPointerEnter={event => { if (event.pointerType !== 'touch' && window.matchMedia('(hover:hover) and (pointer:fine)').matches) setActive(item.id); }} onPointerLeave={event => setActive(event.currentTarget.querySelector(':focus-visible') ? item.id : null)} onFocus={() => { if (window.matchMedia('(hover:hover) and (pointer:fine)').matches) setActive(item.id); }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(':hover')) setActive(null); }}>
          {selected && <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center"><Checkbox aria-label={item.prompt} checked={selected.has(item.id)} onChange={() => onOpen(item.id)}/></label>}
          <button type="button" className={`flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 text-left md:min-h-11 md:py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${selected ? 'pl-1' : 'pl-4'}`} onClick={() => onOpen(item.id)}>
            <span title={displayCode(item)} className="min-w-[3.5rem] max-w-20 shrink-0 truncate font-mono text-xs text-muted-foreground">{displayCode(item)}</span>
            <span className="min-w-0 flex-1"><span className="line-clamp-2 break-words text-sm leading-6">{item.prompt}</span>{item.question_type && <span className="block text-[13px] leading-5 text-muted-foreground md:hidden">{t(item.question_type)}</span>}</span>
            {item.question_type && <span className="hidden max-w-40 shrink-0 truncate text-[13px] text-muted-foreground md:block">{t(item.question_type)}</span>}
          </button>
          <div className="relative h-11 w-[5.5rem] shrink-0 [@media(hover:hover)_and_(pointer:fine)]:w-[8.5rem]">
            <div aria-hidden={controls} className={`absolute inset-0 flex items-center justify-end gap-3 px-2 transition-opacity duration-150 ${controls ? 'pointer-events-none opacity-0' : 'opacity-100'}`}><ProgressDots item={item}/>{!!item.starred && <Star size={16} className="fill-amber-400 text-amber-500"/>}</div>
            <div aria-hidden={!controls} inert={!controls} className={`absolute inset-0 flex items-center justify-end transition-opacity duration-150 ${controls ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
              {ratings.map(value => { const Icon = ratingIcons[value]; return <Button key={value} type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" disabled={busy} aria-label={t(ratingLabels[value])} onClick={() => onRate(item, value)}><Icon size={15}/></Button>; })}<StarButton className="!h-8 !w-8" item={item} busy={busy} onStar={onStar}/>
            </div>
          </div>
        </li>; })}</ul>
      </section>;
    })}
  </div>;
}
