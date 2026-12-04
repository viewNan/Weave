'use client';

import { useEffect, useState } from 'react';
import { CalendarPlus, ChevronDown, ChevronRight, Copy, Ellipsis, Play, Plus } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Checkbox } from '../../../components/ui/checkbox';
import { DropdownMenu, DropdownMenuItem } from '../../../components/ui/dropdown-menu';
import { Input } from '../../../components/ui/input';
import { TabsList, TabsTrigger } from '../../../components/ui/tabs';
import { Textarea } from '../../../components/ui/textarea';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { addDays, daysBetween, displayCode, displayCodeList, fluentProgress, parseCodeList, planGroupIds, planItems, studyDay, type Dashboard, type PracticeGroup, type PracticeInterview, type PracticeItem, type PracticePlan, type PracticeTemplate } from '../domain';

type Mutate = (body: Record<string, unknown>) => Promise<unknown>;
export type PlanPrefill = { groupIds: string[]; source: string };

const shortDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
const quickDays: [number, string, string][] = [[1, '明天', '改到明天'], [3, '3 天后', '改到 3 天后'], [7, '1 周后', '改到 1 周后']];
function useCountdown() {
  const { t } = useLanguage();
  return (today: string, day: string) => { const days = daysBetween(today, day); return days === 0 ? t('今天') : days === 1 ? t('明天') : days > 0 ? t('{0} 天后', days) : t('逾期 {0} 天', -days); };
}

/** Interviews further out than this are folded into the footer so the card stays short. */
const NEAR_DAYS = 7;
export const aiPrompt = (text: string, items: PracticeItem[]) => `${text}\n\n${items.map(item => `${displayCode(item)} ${item.prompt.replace(/\s+/gu, ' ')}`).join('\n')}`;

export function TodayPanel({ data, items, groups, busy, onStart, onMutate, onPlan, onInterview, onCopy }: {
  data: Dashboard; items: PracticeItem[]; groups: PracticeGroup[]; busy: boolean; onStart: (items: PracticeItem[]) => void; onMutate: Mutate;
  onPlan: () => void; onInterview: (interview?: PracticeInterview) => void; onCopy: (text: string) => void;
}) {
  const { t } = useLanguage(), countdown = useCountdown(), today = data.day;
  const [collapsed, setCollapsed] = useState(false), [more, setMore] = useState(false);
  useEffect(() => { try { setCollapsed(localStorage.getItem('practice-today-collapsed') === '1'); } catch {} }, []);
  const toggle = () => { setCollapsed(!collapsed); try { localStorage.setItem('practice-today-collapsed', collapsed ? '0' : '1'); } catch {} };
  const active = data.interviews.filter(interview => !interview.archived && interview.day >= today);
  const near = active.filter(interview => daysBetween(today, interview.day) <= NEAR_DAYS), far = active.filter(interview => daysBetween(today, interview.day) > NEAR_DAYS);
  const due = data.plans.filter(plan => !plan.done && plan.day <= today), upcoming = data.plans.filter(plan => !plan.done && plan.day > today);
  const later = [far.length && t('{0} 场面试', far.length), upcoming.length && t('{0} 个计划', upcoming.length)].filter(Boolean).join('、');
  const shownInterviews = more ? [...near, ...far] : near, shownPlans = more ? [...due, ...upcoming] : due;
  // The days-left numeral is the one bold element: it marks a row as an interview without a label.
  const interviewRow = (interview: PracticeInterview) => { const list = parseCodeList(interview.source, items).matched, days = daysBetween(today, interview.day), urgent = days <= 2;
    const open = list.filter(item => fluentProgress(item).status !== 'passed').length;
    const detail = [interview.stage, list.length ? t('{0} 题未过（共 {1} 题）', open, list.length) : ''].filter(Boolean).join('、');
    return <div key={interview.id} className="flex items-center gap-3 px-3 py-2.5">
      <div title={interview.day} className={`flex w-10 shrink-0 flex-col items-center leading-none tabular-nums ${urgent ? 'text-red-600' : 'text-foreground'}`}>
        {days === 0 ? <span className="text-base font-semibold">{t('今天')}</span> : <><span className="text-2xl font-semibold">{days}</span><span className="mt-1 text-[11px] text-muted-foreground">{t('天后')}</span></>}
      </div>
      <button type="button" className="min-w-0 flex-1 text-left" title={t('编辑面试：{0}', interview.company)} disabled={busy} onClick={() => onInterview(interview)}>
        <span className="block truncate text-sm font-medium">{interview.company}</span>
        {detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}
      </button>
      <Button variant="outline" className="h-9 shrink-0" disabled={busy || !list.length} onClick={() => onStart(list)}><Play size={14}/>{t('冲刺')}</Button>
    </div>; };
  const planRow = (plan: PracticePlan) => { const list = planItems(plan, items, groups), late = plan.day < today;
    return <div key={plan.id} className="flex items-center gap-3 rounded-md px-3 py-1.5 hover:bg-background">
      <div className="flex w-10 shrink-0 justify-center"><DoneBox plan={plan} busy={busy} onMutate={onMutate}/></div>
      <span className="min-w-0 flex-1 truncate text-sm">{plan.title}</span>
      {/* An overdue tag is also the one-click way to bring the plan back to today. */}
      {late ? <button type="button" className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium tabular-nums text-amber-900 hover:bg-amber-200" title={t('顺延到今天')} disabled={busy} onClick={() => void onMutate({ action: 'plan', mode: 'move', id: plan.id, day: today })}>{countdown(today, plan.day)}</button>
        : plan.day > today && <span title={plan.day} className="shrink-0 text-xs tabular-nums text-muted-foreground">{countdown(today, plan.day)}</span>}
      <Button variant="outline" className="h-9 shrink-0 px-3" aria-label={t('开始')} disabled={busy || !list.length} onClick={() => onStart(list)}><Play size={14}/><span className="hidden sm:inline">{t('开始')}</span></Button>
      <PlanMenu plan={plan} today={today} busy={busy} onMutate={onMutate} onCopy={() => onCopy(aiPrompt(t('请用日语按下面的顺序逐题面试我：每次只问一题，等我回答后再问下一题。'), list))}/>
    </div>; };
  // Interviews form one white deadline block; plans are a plain checklist on the tray, so the two read differently by shape.
  return <section aria-label={t('今日安排')} className="!mb-6 rounded-xl border border-slate-300 bg-muted p-2">
    <div className="flex items-center gap-1">
      <Button variant="ghost" className="h-9 shrink-0 gap-1 whitespace-nowrap px-2 text-sm font-semibold" aria-expanded={!collapsed} onClick={toggle}>{collapsed ? <ChevronRight size={15}/> : <ChevronDown size={15}/>}{t('今日安排')}
        {collapsed && (near.length + due.length) > 0 && <span className="text-xs font-normal text-muted-foreground">{near.length + due.length}</span>}</Button>
      <Button variant="ghost" className="ml-auto h-9 whitespace-nowrap px-2 text-xs text-muted-foreground" aria-label={t('规划复习')} title={t('规划复习')} disabled={busy} onClick={onPlan}><CalendarPlus size={14}/><span className="hidden sm:inline">{t('规划复习')}</span></Button>
      <Button variant="ghost" className="h-9 whitespace-nowrap px-2 text-xs text-muted-foreground" aria-label={t('添加面试')} title={t('添加面试')} disabled={busy} onClick={() => onInterview()}><Plus size={14}/><span className="hidden sm:inline">{t('添加面试')}</span></Button>
    </div>
    {!collapsed && <>
      {shownInterviews.length > 0 && <div className="mt-1 divide-y rounded-lg border bg-background">{shownInterviews.map(interviewRow)}</div>}
      {shownPlans.length > 0 && <div className="mt-1.5">{shownPlans.map(planRow)}</div>}
      {!near.length && !due.length && !more && <p className="px-3 py-1.5 text-sm text-muted-foreground">{t('今天没有安排。')}</p>}
      {later && <button type="button" className="mt-1 block w-full rounded-md px-3 py-1.5 text-left text-xs text-muted-foreground hover:bg-background" aria-expanded={more} onClick={() => setMore(!more)}>{more ? t('收起') : t('之后还有 {0}', later)}</button>}
    </>}
  </section>;
}

function DoneBox({ plan, busy, onMutate }: { plan: PracticePlan; busy: boolean; onMutate: Mutate }) {
  const { t } = useLanguage();
  return <Checkbox className="shrink-0" checked={!!plan.done} disabled={busy} aria-label={t(plan.done ? '标记未完成：{0}' : '标记完成：{0}', plan.title)}
    onChange={() => void onMutate({ action: 'plan', mode: plan.done ? 'undone' : 'done', id: plan.id })}/>;
}

/** Rescheduling, copying for AI practice and deleting live in one quiet menu instead of inline controls. */
function PlanMenu({ plan, today, busy, onMutate, onCopy }: { plan: PracticePlan; today: string; busy: boolean; onMutate: Mutate; onCopy: () => void }) {
  const { t } = useLanguage();
  const move = (day: string) => void onMutate({ action: 'plan', mode: 'move', id: plan.id, day });
  return <DropdownMenu label={t('更多：{0}', plan.title)} disabled={busy} triggerClassName="h-9 w-9 shrink-0 border-transparent !bg-transparent px-0 hover:!bg-background" trigger={<Ellipsis size={16}/>}>{close => <>
    <DropdownMenuItem onClick={() => { close(); onCopy(); }}><Copy size={14}/>{t('复制题单给 AI')}</DropdownMenuItem>
    {plan.day < today && <DropdownMenuItem onClick={() => { close(); move(today); }}>{t('顺延到今天')}</DropdownMenuItem>}
    {quickDays.map(([offset, label, moveLabel]) => <DropdownMenuItem key={label} onClick={() => { close(); move(addDays(today, offset)); }}>{t(moveLabel)}</DropdownMenuItem>)}
    <label className="flex min-h-11 items-center gap-2 px-3 text-sm"><span className="shrink-0">{t('自选')}</span>
      <Input type="date" className="h-9 min-w-0 text-xs" aria-label={t('改期：{0}', plan.title)} defaultValue={plan.day} onChange={event => { if (event.target.value) { close(); move(event.target.value); } }}/></label>
    <DropdownMenuItem className="text-destructive" onClick={() => { close(); void onMutate({ action: 'plan', mode: 'archive', id: plan.id }); }}>{t('删除')}</DropdownMenuItem>
  </>}</DropdownMenu>;
}

export function PlannerContent({ data, items, groups, busy, prefill, onMutate, onCopy }: {
  data: Dashboard; items: PracticeItem[]; groups: PracticeGroup[]; busy: boolean; prefill: PlanPrefill | null; onMutate: Mutate; onCopy: (text: string) => void;
}) {
  const { t } = useLanguage(), today = data.day;
  const open = data.plans.filter(plan => !plan.done), done = data.plans.filter(plan => plan.done).reverse();
  const [tab, setTab] = useState<'new' | 'all'>('new');
  return <>
    <TabsList role="group" aria-label={t('复习规划')} className="w-full">
      <TabsTrigger type="button" className="flex-1" active={tab === 'new'} aria-pressed={tab === 'new'} onClick={() => setTab('new')}>{t('新建计划')}</TabsTrigger>
      <TabsTrigger type="button" className="flex-1" active={tab === 'all'} aria-pressed={tab === 'all'} onClick={() => setTab('all')}>{t('全部计划（{0}）', open.length)}</TabsTrigger>
    </TabsList>
    {tab === 'new' ? <NewPlan data={data} items={items} groups={groups} busy={busy} prefill={prefill} onMutate={onMutate} onSaved={() => setTab('all')}/> : <div className="space-y-2">
      {open.length ? <div className="divide-y rounded-md border">{open.map(plan => <PlanLine key={plan.id} plan={plan} today={today} items={items} groups={groups} busy={busy} onMutate={onMutate} onCopy={onCopy}/>)}</div>
        : <p className="text-sm text-muted-foreground">{t('还没有计划。')}</p>}
      {done.length > 0 && <details className="text-sm"><summary className="cursor-pointer py-2 text-xs text-muted-foreground">{t('最近完成（{0}）', done.length)}</summary>
        <div className="divide-y rounded-md border text-muted-foreground">{done.map(plan => <PlanLine key={plan.id} plan={plan} today={today} items={items} groups={groups} busy={busy} onMutate={onMutate} onCopy={onCopy}/>)}</div></details>}
    </div>}
  </>;
}

function PlanLine({ plan, today, items, groups, busy, onMutate, onCopy }: { plan: PracticePlan; today: string; items: PracticeItem[]; groups: PracticeGroup[]; busy: boolean; onMutate: Mutate; onCopy: (text: string) => void }) {
  const { t } = useLanguage(), list = planItems(plan, items, groups);
  return <div className="flex items-center gap-3 px-3 py-1">
    <DoneBox plan={plan} busy={busy} onMutate={onMutate}/>
    <span className={`w-10 shrink-0 text-xs tabular-nums ${!plan.done && plan.day < today ? 'text-amber-700' : 'text-muted-foreground'}`}>{shortDay(plan.day)}</span>
    <span className={`min-w-0 flex-1 truncate text-sm ${plan.done ? 'line-through' : ''}`}>{plan.title}</span>
    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t('{0} 题', list.length)}</span>
    <PlanMenu plan={plan} today={today} busy={busy} onMutate={onMutate} onCopy={() => onCopy(aiPrompt(t('请用日语按下面的顺序逐题面试我：每次只问一题，等我回答后再问下一题。'), list))}/>
  </div>;
}

function NewPlan({ data, items, groups, busy, prefill, onMutate, onSaved }: {
  data: Dashboard; items: PracticeItem[]; groups: PracticeGroup[]; busy: boolean; prefill: PlanPrefill | null; onMutate: Mutate; onSaved: () => void;
}) {
  const { t } = useLanguage(), today = data.day;
  const [day, setDay] = useState(addDays(today, 1)), [title, setTitle] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set(prefill?.groupIds ?? [])), [source, setSource] = useState(prefill?.source ?? '');
  const count = planItems({ group_ids: JSON.stringify([...picked]), source }, items, groups).length;
  const pickedNames = groups.filter(group => picked.has(group.id)).map(group => group.name);
  // When each module was last practised and when it is next planned.
  const lastDay = (groupId: string) => items.filter(item => item.group_id === groupId && item.last_rated_at).map(item => studyDay(new Date(item.last_rated_at!))).sort().at(-1);
  const nextDay = (groupId: string) => data.plans.filter(plan => !plan.done && plan.day >= today && planGroupIds(plan).includes(groupId)).map(plan => plan.day).sort()[0];
  async function create() {
    const name = title.trim() || (pickedNames.length ? pickedNames.join('、') : t('题号清单'));
    if (await onMutate({ action: 'plan', mode: 'create', id: crypto.randomUUID(), day, title: name.slice(0, 100), groupIds: [...picked], source })) onSaved();
  }
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      {quickDays.map(([offset, label]) => <Button key={label} type="button" variant={day === addDays(today, offset) ? 'default' : 'outline'} className="h-9 text-xs" onClick={() => setDay(addDays(today, offset))}>{t(label)}</Button>)}
      <Input type="date" className="h-9 !w-[9.5rem] shrink-0 text-xs" aria-label={t('复习日期')} min={today} value={day} onChange={event => { if (event.target.value) setDay(event.target.value); }}/>
    </div>
    <div className="max-h-72 divide-y overflow-y-auto rounded-md border">{groups.map(group => { const last = lastDay(group.id), next = nextDay(group.id);
      return <label key={group.id} className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-accent">
        <Checkbox checked={picked.has(group.id)} onChange={() => setPicked(current => { const copy = new Set(current); if (!copy.delete(group.id)) copy.add(group.id); return copy; })}/>
        <span className="min-w-0 flex-1 truncate">{group.name}</span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{[last && t('上次 {0}', shortDay(last)), next && t('已排 {0}', shortDay(next))].filter(Boolean).join(' · ')}</span>
      </label>; })}</div>
    <details open={!!prefill?.source} className="text-sm"><summary className="cursor-pointer py-1 text-xs text-muted-foreground">{t('更多选项')}</summary>
      <div className="mt-2 space-y-2">
        <Input className="h-11" maxLength={100} aria-label={t('计划名称（可选）')} placeholder={pickedNames.join('、') || t('计划名称（可选）')} value={title} onChange={event => setTitle(event.target.value)}/>
        <Textarea className="min-h-24 font-mono text-sm" aria-label={t('粘贴题号（每行一个）')} value={source} onChange={event => setSource(event.target.value)} placeholder={t('粘贴题号（每行一个）')}/>
      </div></details>
    <div className="flex justify-end"><Button className="h-11" disabled={busy || !count} onClick={() => void create()}><CalendarPlus size={15}/>{t('排到 {0}（{1} 题）', shortDay(day), count)}</Button></div>
  </div>;
}

export function InterviewForm({ interview, items, templates = [], busy, prompt, onMutate, onDone }: {
  interview?: PracticeInterview; items: PracticeItem[]; templates?: PracticeTemplate[]; busy: boolean; prompt: string; onMutate: Mutate; onDone: () => void;
}) {
  const { t } = useLanguage();
  const [form, setForm] = useState({ company: interview?.company ?? '', stage: interview?.stage ?? '', day: interview?.day ?? '', source: displayCodeList(interview?.source ?? '', items), note: interview?.note ?? '' });
  const [copied, setCopied] = useState(false);
  const preview = parseCodeList(form.source, items);
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value });
  // A template's codes are appended, skipping lines already in the list.
  const addTemplate = (id: string) => { const template = templates.find(entry => entry.id === id); if (!template) return;
    const lines = form.source.split(/\r?\n/u).filter(line => line.trim()), seen = new Set(lines.map(line => line.trim()));
    setForm({ ...form, source: [...lines, ...displayCodeList(template.source, items).split(/\r?\n/u).filter(line => line.trim() && !seen.has(line.trim()))].join('\n') }); };
  const activeTemplates = templates.filter(template => !template.archived);
  // The AI prompt asks for questions for this interview specifically.
  const interviewPrompt = `${t('这是我即将参加的面试：{0}{1}。请按这场面试最可能问到的内容出题。', form.company || '…', form.stage ? ` / ${form.stage}` : '')}\n\n${prompt}`;
  return <form className="space-y-4" onSubmit={async event => { event.preventDefault(); if (await onMutate({ action: 'interview', mode: interview ? 'update' : 'create', id: interview?.id ?? crypto.randomUUID(), ...form })) onDone(); }}>
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_9.5rem]">
      <label className="space-y-1 text-sm"><span>{t('公司')}</span><Input required maxLength={100} value={form.company} onChange={set('company')}/></label>
      <label className="space-y-1 text-sm"><span>{t('岗位 / 轮次（可选）')}</span><Input maxLength={100} placeholder={t('例：SE 二次面试')} value={form.stage} onChange={set('stage')}/></label>
      <label className="space-y-1 text-sm"><span>{t('面试日期')}</span><Input type="date" required value={form.day} onChange={set('day')}/></label>
    </div>
    <div className="space-y-2 text-sm">
      <div className="flex items-center justify-between gap-2"><label htmlFor="interview-source" className="mr-auto">{t('题号，每行一个')}</label>
        {activeTemplates.length > 0 && <select aria-label={t('从模板导入')} className="h-9 max-w-40 rounded-md border border-input bg-background px-2 text-xs text-muted-foreground" value="" disabled={busy} onChange={event => addTemplate(event.target.value)}>
          <option value="">{t('从模板导入')}</option>{activeTemplates.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}</select>}
        <Button type="button" variant="ghost" className="h-9 px-2 text-xs text-muted-foreground" onClick={() => { void navigator.clipboard.writeText(interviewPrompt).then(() => setCopied(true)).catch(() => {}); }}><Copy size={14}/>{t(copied ? '已复制。' : '复制 Prompt')}</Button></div>
      <Textarea id="interview-source" className="min-h-32 font-mono text-sm" maxLength={10000} value={form.source} onChange={set('source')} placeholder={'A01\nSA01\nX01'}/>
      {form.source.trim() && <details open={preview.unmatched.length > 0} className="text-xs"><summary className="cursor-pointer text-muted-foreground">{t('识别到 {0} 道题', preview.matched.length)}{preview.unmatched.length > 0 && <span className="text-destructive"> · {t('未识别 {0} 行', preview.unmatched.length)}</span>}</summary>
        <ol className="mt-2 max-h-40 list-decimal space-y-1 overflow-y-auto pl-6">{preview.matched.map(item => <li key={item.id} className="break-words"><span className="font-mono text-muted-foreground">{displayCode(item)}</span> {item.prompt}</li>)}</ol>
        {preview.unmatched.length > 0 && <ul className="mt-1 space-y-1 text-destructive">{preview.unmatched.map((line, index) => <li key={index} className="break-words">{line}</li>)}</ul>}
      </details>}
    </div>
    <label className="block space-y-1 text-sm"><span>{t('备注（可选）')}</span><Textarea className="min-h-16" maxLength={2000} value={form.note} onChange={set('note')}/></label>
    <div className="flex items-center gap-2">
      {interview && <Button type="button" variant="ghost" className="text-xs text-muted-foreground" disabled={busy} onClick={async () => { if (await onMutate({ action: 'interview', mode: 'archive', id: interview.id })) onDone(); }}>{t('归档面试')}</Button>}
      <Button className="ml-auto" disabled={busy}>{t('保存')}</Button>
    </div>
  </form>;
}
