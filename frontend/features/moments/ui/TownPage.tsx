'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { kindLabels, kinds, weekOf, type Kind, type Moment } from '../domain';
import { kindColors, Town, type House } from './art';
import { axisMonth, dayLabel, monthLabel, weekSign } from './dates';
import ExportSheet from './ExportSheet';
import MomentCard from './MomentCard';
import type { Actions, Data } from './Moments';
import s from './moments.module.css';

const PAGE = 60;
export default function TownPage({ data: { today, moments, months }, wide, open, setOpen, actions }: { data: Data; wide: boolean; open: string; setOpen: (id: string) => void; actions: Actions }) {
  const { language, t } = useLanguage();
  const [by, setBy] = useState<'week' | 'month'>('week'), [period, setPeriod] = useState(''), [kind, setKind] = useState<Kind | ''>(''), [caring, setCaring] = useState(false);
  const [count, setCount] = useState(PAGE), [exporting, setExporting] = useState(false);
  const periodOf = (moment: Moment) => by === 'week' ? weekOf(moment.happened_on) : moment.happened_on.slice(0, 7);
  const houses = useMemo(() => {
    const groups = new Map<string, Moment[]>();
    for (const moment of [...moments].reverse()) { const key = periodOf(moment); groups.set(key, [...groups.get(key) ?? [], moment]); }
    return [...groups].map(([key, notes]): House => ({ key, notes, label: by === 'week' ? weekSign(key, language) : axisMonth(key, language) }));
  }, [moments, by, language]);
  const periodName = (key: string) => by === 'month' ? monthLabel(key, today, language) : key === weekOf(today) ? t('这周') : t('{0}那周', dayLabel(key, today, language));
  const list = moments.filter(moment => (!period || periodOf(moment) === period) && (!kind || moment.kind === kind) && (!caring || moment.care));
  // A note opened from another page may be far down the list.
  const place = list.findIndex(moment => moment.id === open), shown = Math.max(count, place + 1);
  const opened = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) opened.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const choose = (run: () => void) => { run(); setOpen(''); setCount(PAGE); };

  if (!moments.length) return <p className={s.empty}>{t('这里还空着。记下第一件事，就会有第一栋房子。')}</p>;
  return <div className={s.town}>
    <div className={s.scene}>
      <Town houses={houses} pick={period} wide={wide} onPick={key => choose(() => setPeriod(period === key ? '' : key))} />
      <button type="button" className={`${s.icon} ${s.export}`} aria-label={t('导出')} title={t('导出')} onClick={() => setExporting(true)}><Download aria-hidden="true" /></button>
      <div className={s.by} role="group" aria-label={t('一栋房子代表多久')}>{(['week', 'month'] as const).map(value => <button key={value} type="button" aria-pressed={by === value} onClick={() => choose(() => { setBy(value); setPeriod(''); })}>{t(value === 'week' ? '按周' : '按月')}</button>)}</div>
    </div>
    <div className={s.picks}>
      <label className={s.when}><select aria-label={t('看哪段时间')} value={period} onChange={event => { const value = event.target.value; choose(() => setPeriod(value)); }}><option value="">{t('所有时间')}</option>{[...houses].reverse().map(house => <option key={house.key} value={house.key}>{periodName(house.key)}</option>)}</select></label>
      <label className={s.when}><select aria-label={t('看哪种事')} value={kind} onChange={event => { const value = event.target.value as Kind | ''; choose(() => setKind(value)); }}><option value="">{t('所有事')}</option>{kinds.map(value => <option key={value} value={value}>{t(kindLabels[value])}</option>)}</select></label>
      <button type="button" className={s.mind} aria-pressed={caring} onClick={() => choose(() => setCaring(!caring))}>{t('我在意的')}</button>
    </div>
    {!list.length ? <p className={s.empty}>{t(caring ? '还没有写过。' : '这里没有。')}</p>
      : <div className={s.list}>{list.slice(0, shown).map(moment => caring && open !== moment.id
        ? <button key={moment.id} type="button" className={s.quote} style={{ background: kindColors[moment.kind] }} onClick={() => setOpen(moment.id)}>{moment.care}<small>{moment.text}<br />{dayLabel(moment.happened_on, today, language)}</small></button>
        : <div key={moment.id} ref={open === moment.id ? opened : undefined} className={open === moment.id ? s.full : undefined}><MomentCard moment={moment} today={today} open={open === moment.id} toggle={() => setOpen(open === moment.id ? '' : moment.id)} actions={actions} /></div>)}</div>}
    {list.length > shown && <button type="button" className={`${s.plain} ${s.wide}`} aria-label={t('再往前看')} title={t('再往前看')} onClick={() => setCount(shown + PAGE)}><ChevronDown aria-hidden="true" /></button>}
    {exporting && <ExportSheet data={{ today, moments, months }} close={() => setExporting(false)} />}
  </div>;
}
