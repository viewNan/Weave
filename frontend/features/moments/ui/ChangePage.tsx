'use client';
import { useState } from 'react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { addMonths, amountLabels, kindLabels, kinds, lookBackLabels, lookBacks, monthQuestions, recentMonths, type Amount, type LookBack, type Moment } from '../domain';
import { DOWN, INK, kindColors, PALE, press, Sign, UP } from './art';
import { axisMonth, dayLabel, monthLabel } from './dates';
import type { Data } from './Moments';
import s from './moments.module.css';

const time = (day: string) => Date.parse(`${day}T00:00:00Z`);
/** Pushes points apart to at least `gap`, then back inside `max`, keeping their order. */
function spread(points: number[], gap: number, max: number) {
  const placed = [...points];
  for (let i = 1; i < placed.length; i++) placed[i] = Math.max(placed[i], placed[i - 1] + gap);
  for (let i = placed.length - 1, limit = max; i >= 0; i--, limit -= gap) placed[i] = Math.min(placed[i], limit);
  return placed;
}

/** Up to six months of decisions; older ones still count towards the total. */
function useSpan(decisions: Moment[], today: string) {
  const current = today.slice(0, 7), earliest = decisions[0].happened_on.slice(0, 7), oldest = addMonths(current, -5), newest = addMonths(current, -2);
  const first = earliest < oldest ? oldest : earliest > newest ? newest : earliest;
  const months = recentMonths(today, 6).filter(month => month >= first), from = time(`${first}-01`), to = time(`${addMonths(current, 1)}-01`);
  return { months, at: (day: string, left: number, right: number) => left + (time(day) - from) / (to - from) * (right - left), recent: decisions.filter(moment => moment.happened_on >= `${first}-01`), cut: earliest < oldest };
}

function Hill({ decisions, today }: { decisions: Moment[]; today: string }) {
  const { language, t } = useLanguage();
  const { months, at, recent } = useSpan(decisions, today);
  const total = decisions.length, before = total - recent.length, floor = before ? .2 : 0;
  // Older decisions are the ground the last six months start from; from there the hill only rises, one step per decision.
  const height = (count: number) => 208 - (floor + (recent.length ? (count - before) / recent.length * (1 - floor) : 0)) * 106;
  const xs = spread(recent.map(moment => at(moment.happened_on, 28, 320)), Math.min(11, 285 / recent.length), 318);
  const points: [number, number][] = [[-8, height(before) + (before ? 0 : 6)], [14, height(before) + (before ? 0 : 4)], ...xs.map((x, i): [number, number] => [Math.max(x, 15 + i * .1), height(before + i + 1)]), [344, height(total) - 1]];
  // Smooth curve that never dips between two points (monotone cubic).
  const slope = points.slice(1).map((point, i) => (point[1] - points[i][1]) / (point[0] - points[i][0]));
  const tangent = points.map((_, i) => i === 0 ? slope[0] : i === points.length - 1 ? 0 : slope[i - 1] * slope[i] <= 0 ? 0 : 2 * slope[i - 1] * slope[i] / (slope[i - 1] + slope[i]));
  const n = (value: number) => value.toFixed(1);
  const path = points.slice(1).reduce((line, point, i) => { const last = points[i], step = (point[0] - last[0]) / 3; return `${line}C${n(last[0] + step)} ${n(last[1] + tangent[i] * step)} ${n(point[0] - step)} ${n(point[1] - tangent[i + 1] * step)} ${n(point[0])} ${n(point[1])}`; }, `M${points[0]}`);
  return <section className={s.hill}><h3><b>{total}</b>{t('次，自己拿的主意')}</h3>
    <svg viewBox="0 84 335 172" role="img" aria-label={t('记下的决定，一共 {0} 个', total)}><path d={`${path}V268H-8z`} fill="#C5D49B" />
      {points.slice(2, -1).map(([x, y], i) => <g key={recent[i].id}><rect x={x - 1.5} y={y - 14} width="3" height="16" fill="#7B4A2C" /><ellipse cx={x} cy={y - 22} rx="8.5" ry="11" fill={i % 2 ? '#7E9A4B' : '#5F7F4A'} /><title>{`${dayLabel(recent[i].happened_on, today, language)} ${recent[i].text}`}</title></g>)}
      {months.map(month => <text key={month} x={at(`${month}-01`, 28, 320)} y="245" textAnchor="middle" fill={INK}>{axisMonth(month, language)}</text>)}</svg></section>;
}

const rows: { value: LookBack; color: string }[] = [...lookBacks.map((value, i) => ({ value, color: [kindColors.decision, UP, DOWN][i] })), { value: '', color: PALE }];
function LookingBack({ decisions, today, look }: { decisions: Moment[]; today: string; look: (id: string) => void }) {
  const { language, t } = useLanguage();
  const { months, at, recent, cut } = useSpan(decisions, today), [picked, setPicked] = useState('');
  const chosen = recent.find(moment => moment.id === picked) ?? recent.at(-1), y = (row: number) => 26 + row * 37;
  const lanes = rows.map(row => { const list = recent.filter(moment => moment.look_back === row.value); return { ...row, list, xs: spread(list.map(moment => at(moment.happened_on, 28, 320)), Math.min(25, 280 / Math.max(1, list.length)), 308) }; });
  const lane = lanes.findIndex(row => row.list.includes(chosen!)), x = lane < 0 ? 0 : lanes[lane].xs[lanes[lane].list.indexOf(chosen!)];
  return <section><h3>{t('那些决定，现在回头看')}{cut && <small>{t('最近半年')}</small>}</h3>
    {chosen && <button type="button" className={s.tip} style={{ '--x': `${x / 335 * 100}%` } as React.CSSProperties} onClick={() => look(chosen.id)}><span>{chosen.text}</span><small>{dayLabel(chosen.happened_on, today, language)}{t('，')}{t(lookBackLabels[chosen.look_back])}</small></button>}
    <svg className={s.chart} viewBox="0 0 335 178">
      {months.map(month => { const left = at(`${month}-01`, 28, 320); return <g key={month}><path d={`M${left} 4V154`} stroke="#EBE2DC" strokeWidth="2" /><text x={left} y="173" textAnchor="middle">{axisMonth(month, language)}</text></g>; })}
      {chosen && <path d={`M${x} 0V${y(lane)}`} stroke={INK} strokeWidth="2" />}
      {lanes.map((row, r) => <g key={row.value}>
        {row.xs.map((left, i) => <g key={i}>{row.xs[i + 1] - left < 34 && <rect x={left} y={y(r) - 16} width={row.xs[i + 1] - left} height="32" fill={row.color} />}<circle cx={left} cy={y(r)} r="16" fill={row.color} /></g>)}
        {row.list.map((moment, i) => <g key={moment.id} style={{ cursor: 'pointer' }} {...press(`${dayLabel(moment.happened_on, today, language)} ${moment.text}`, () => setPicked(moment.id), chosen === moment)}><rect x={row.xs[i] - 12.5} y={y(r) - 21} width="25" height="42" fill="transparent" /><circle cx={row.xs[i]} cy={y(r)} r={chosen === moment ? 7 : 3.5} fill={chosen === moment ? INK : '#ffffffd0'} /></g>)}
      </g>)}
    </svg>
    <div className={s.legend}>{lanes.map(row => <span key={row.value}><i style={{ background: row.color }} />{t(lookBackLabels[row.value])}<b>{row.list.length}</b></span>)}</div></section>;
}

const heights: Partial<Record<Amount, number>> = { none: 7, few: 40, many: 80 };
/** Two answers to one question, up and down from the middle. Only three heights, so there is no scale; the words are below. */
function Monthly({ data: { months, today }, fill, from }: { data: Data; fill: (month: string) => void; from: string }) {
  const { language, t } = useLanguage();
  const [tab, setTab] = useState(0), [month, setMonth] = useState(from || today.slice(0, 7));
  const question = monthQuestions[tab], [up, down] = question.answers as readonly { key: keyof Data['months'][number]['answers']; label: string }[];
  const list = recentMonths(today, 7), middle = down ? 92 : 118, high = down ? 212 : 148, current = month === today.slice(0, 7);
  const answer = (key: typeof up.key, value: string) => months.find(record => record.month === value)?.answers[key];
  const bar = (amount: Amount | undefined, x: number, above: boolean) => {
    if (!amount) return null;
    const size = heights[amount];
    if (!size) return <text className={s.mark} x={x} y={middle + (above ? -10 : 24)} textAnchor="middle">{amount === 'forgot' ? '?' : '–'}</text>;
    return <rect x={x - 15} y={above ? middle - 2 - size : middle + 2} width="30" height={size} rx={Math.min(15, size / 2)} fill={above ? UP : DOWN} />;
  };
  return <div><section><h3>{t(question.chart)}</h3>
    <div className={s.seg} role="group" aria-label={t('看哪个问题')}>{monthQuestions.map((item, i) => <button key={item.key} type="button" aria-pressed={tab === i} onClick={() => setTab(i)}>{t(item.tab)}</button>)}</div>
    <svg className={s.chart} viewBox={`0 0 335 ${high}`}>{list.map((value, i) => { const x = 25 + i * 47.5; return <g key={value} style={{ cursor: 'pointer' }} {...press(monthLabel(value, today, language), () => setMonth(value), month === value)}>
      <rect x={x - 22} y="0" width="44" height={high} rx="22" fill={month === value ? '#F1EAE5' : 'transparent'} />{bar(answer(up.key, value), x, true)}{down && bar(answer(down.key, value), x, false)}
      <text x={x} y={high - 11} textAnchor="middle" className={month === value ? s.now : undefined}>{axisMonth(value, language)}</text></g>; })}</svg>
    <div className={s.panel} aria-live="polite"><b>{monthLabel(month, today, language)}</b>{[up, down].filter(Boolean).map((item, i) => { const amount = answer(item.key, month); return <span key={item.key}><i style={{ background: i ? DOWN : UP }} />{t(item.label)}<em>{t(amount ? amountLabels[amount] : '没填')}</em></span>; })}</div>
  </section><button type="button" className={`${s.save} ${s.wide}`} onClick={() => fill(month)}>{current ? t('回想一下这个月') : t('回想一下{0}', monthLabel(month, today, language))}</button></div>;
}

function Kinds({ moments }: { moments: Moment[] }) {
  const { t } = useLanguage();
  const counts = kinds.map(kind => ({ kind, count: moments.filter(moment => moment.kind === kind).length })).filter(item => item.count)
    .sort((a, b) => Number(a.kind === 'other') - Number(b.kind === 'other') || b.count - a.count), most = Math.max(...counts.map(item => item.count));
  return <section className={s.kinds}><h3>{t('记得最多的是哪种事')}</h3>{counts.map(({ kind, count }) => <div key={kind}><i style={{ width: `${count / most * 55}%`, background: kindColors[kind] }}><Sign kind={kind} size={36} bare /></i><span>{t(kindLabels[kind])}</span><b>{count}</b></div>)}</section>;
}

const tabs = ['拿过的主意', '每月回想', '记了什么'];
/** `from` is the month just looked back on, to return to its chart. */
export default function ChangePage({ data, look, fill, from }: { data: Data; look: (id: string) => void; fill: (month: string) => void; from: string }) {
  const { t } = useLanguage();
  const [tab, setTab] = useState(from ? 1 : 0), decisions = data.moments.filter(moment => moment.kind === 'decision').reverse();
  return <div className={s.change}>
    <div className={s.seg} role="group" aria-label={t('变化')}>{tabs.map((label, i) => <button key={label} type="button" aria-pressed={tab === i} onClick={() => setTab(i)}>{t(label)}</button>)}</div>
    {tab === 0 ? decisions.length ? <div className={s.pair}><Hill decisions={decisions} today={data.today} /><LookingBack decisions={decisions} today={data.today} look={look} /></div> : <p className={s.empty}>{t('记一件自己做的决定，这里就会长出一棵树。')}</p>
      : tab === 1 ? <Monthly data={data} fill={fill} from={from} />
      : data.moments.length ? <Kinds moments={data.moments} /> : <p className={s.empty}>{t('这里还空着。')}</p>}
  </div>;
}
