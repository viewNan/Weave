'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, CalendarPlus, Check, ChevronDown, ExternalLink, Mic, Pause, Pencil, Play, RotateCcw, Settings2, Square, Timer } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { DropdownMenu, DropdownMenuItem } from '../../../components/ui/dropdown-menu';
import { Input } from '../../../components/ui/input';
import { Switch } from '../../../components/ui/switch';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { unreachable } from '../../../shared/network';
import { displayName, displayCode, practiceQueue, ratingLabels, ratings, reorderQueue, roundSummary, type PracticeGroup, type PracticeItem, type Rating } from '../domain';
import ItemFields, { EditableField, FieldError, TypeInput, useFieldEditor, type FieldEditor, type SaveItem } from './ItemFields';
import StrategyDrawer from './StrategyDrawer';
import { ratingColors, ratingIcons, StarButton } from './PracticeViews';
import { type DrillEvaluation, countdownPresets, finalSecondsWarning, formatDuration, roundTimingStats, remainingMs, speedPresets } from '../drill';
import { useDrill } from './useDrill';

/** The company version a row practises, if any; shared-answer rows and bank questions have none. */
const variantOf = (item: PracticeItem) => ('variant_id' in item ? (item as { variant_id: string | null }).variant_id : null) ?? undefined;

/** One card visit. The attempt id is kept so retries and re-ratings correct the same record. */
type Visit = { id: string; day: string; rating?: Rating; order?: number; note: string };
type Session = { startedAt: number; round: number; queue: string[]; index: number; visits: Record<string, Visit> };

export default function FocusMode({ initialQueue, items, groups, day, custom = false, company, shuffle, busy, error, onShuffle, onSave, onStar, onEditSave, strategy, onStrategy, onExit, onSchedule }: {
  initialQueue: string[]; items: PracticeItem[]; groups: PracticeGroup[]; day: string; custom?: boolean;
  /** Practising a company list: rows carry variant_id when the company has its own version of the answer. */
  company?: string; shuffle: boolean; busy: boolean; error: string;
  onShuffle: (value: boolean) => void; onSave: (body: Record<string, unknown>) => Promise<unknown>;
  onStar: (item: PracticeItem) => void; onEditSave: SaveItem; strategy: boolean; onStrategy: (open: boolean) => void; onExit: () => void;
  onSchedule: (prefill: { groupIds: string[]; source: string }) => void;
}) {
  const { t } = useLanguage();
  const fieldEditor = useFieldEditor(onEditSave);
  const [editing, setEditing] = useState(false), [expanded, setExpanded] = useState(false);
  const [showAiPanel, setShowAiPanel] = useState(false);
  const drillStop = useRef<(() => void) | null>(null);
  const exit = async () => { if (await fieldEditor.flush()) { drillStop.current?.(); onExit(); } };
  const dialog = useRef<HTMLDialogElement>(null), advance = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [session, setSession] = useState<Session>(() => ({ startedAt: Date.now(), round: 0, queue: initialQueue, index: 0, visits: {} }));
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  const [flash, setFlash] = useState<Rating | null>(null), [timing, setTiming] = useState(false);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => { clearTimeout(advance.current); element?.close(); }; }, []);
  // Questions archived elsewhere drop out of the queue.
  const byId = new Map(items.map(item => [item.id, item]));
  const queue = session.queue.filter(id => byId.has(id));
  const item = byId.get(queue[session.index] ?? '');
  const showingSummary = finished || !item;
  if (showingSummary && finishedAt === null) setFinishedAt(Date.now());
  useEffect(() => { dialog.current?.scrollTo({ top: 0 }); }, [item?.id, showingSummary]);
  const visitFor = (id: string): Visit => {
    const visit = session.visits[id];
    return visit && visit.day === day ? visit : { id: crypto.randomUUID(), day, note: visit?.note ?? '' };
  };
  const keep = (id: string, visit: Visit) => setSession(current => ({ ...current, visits: { ...current.visits, [id]: visit } }));
  const go = (index: number) => { setFinishedAt(null); setFinished(false); setFlash(null); setSession(current => ({ ...current, queue, index })); };
  async function finish() {
    if (busy || editing || flash) return;
    if (await fieldEditor.flush()) setFinished(true);
  }

  async function save(target: PracticeItem, visit: Visit, rating: Rating) {
    // Remember the attempt id before the request so a retry cannot create a second record.
    keep(target.id, visit);
    const saved = await onSave({ action: 'practice', itemId: target.id, variantId: variantOf(target), revision: target.revision, day, id: visit.id, rating, note: visit.note });
    if (saved) keep(target.id, { ...visit, rating, order: visit.order ?? Object.values(session.visits).filter(value => value.rating).length });
    return saved;
  }
  async function rate(value: Rating) {
    if (!item || flash || busy || editing) return;
    if (!await save(item, visitFor(item.id), value)) return;
    setFlash(value);
    const next = session.index + 1;
    advance.current = setTimeout(() => go(next), 350);
  }
  function restart(ids: string[]) {
    const bank = items.filter(value => ids.includes(value.id));
    setFinishedAt(null); setFinished(false); setFlash(null); setSession(current => ({ startedAt: Date.now(), round: current.round + 1, queue: custom ? ids.filter(id => byId.has(id)) : practiceQueue(bank, shuffle), index: 0, visits: {} }));
  }
  function toggleShuffle() {
    onShuffle(!shuffle);
    setSession(current => ({ ...current, queue: reorderQueue(queue, current.index, items, !shuffle) }));
  }
  const { rated, remaining, counts, weak } = roundSummary(queue, session.visits);
  const { totalSeconds, averageSeconds } = roundTimingStats(((finishedAt ?? Date.now()) - session.startedAt) / 1000, rated.length);
  const rawGroupName = groups.find(group => group.id === item?.group_id)?.name ?? (item && 'group_name' in item ? String(item.group_name) : undefined);
  const groupName = rawGroupName === undefined ? undefined : displayName(rawGroupName, t);

  return <dialog ref={dialog} aria-label={t('专注练习')} onCancel={event => { if (event.target === event.currentTarget) { event.preventDefault(); if (strategy) onStrategy(false); else exit(); } }}
    className="console-root m-0 w-screen max-w-none border-0 p-0 text-foreground" style={{ height: '100dvh', maxHeight: '100dvh', overflowY: 'auto', background: 'hsl(var(--muted))' }}>
    <header className="sticky top-0 z-10 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b bg-background px-3 py-2">
      <Button variant="ghost" className="h-11 px-2" onClick={exit}><ArrowLeft size={16}/>{t('退出')}</Button>
      <p className="truncate text-center text-sm font-medium">{showingSummary ? t('本轮结算') : <>{company ? `${company} · ` : ''}{groupName} <span className="tabular-nums text-muted-foreground">({session.index + 1} / {queue.length})</span></>}</p>
      <div className="flex items-center gap-1">
        {!custom && <label className="flex h-11 cursor-pointer items-center gap-2 text-xs"><span>{t(shuffle ? '随机' : '顺序')}</span><Switch checked={shuffle} aria-label={t('随机顺序')} disabled={busy || editing || !!flash || showingSummary} onClick={toggleShuffle}/></label>}
        {!showingSummary && <Button variant="ghost" className="h-11 px-2 text-xs text-muted-foreground" disabled={busy || editing || !!flash} onClick={() => void finish()}>{t('结束练习')}</Button>}
      </div>
    </header>
    <div className={`mx-auto w-full ${showAiPanel && !showingSummary ? "max-w-[1044px] lg:px-0" : "max-w-[680px]"} space-y-4 px-4 pt-6 pb-24 sm:pt-10`}>
      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-background p-3 text-sm text-destructive">{t(error)}</p>}
      {showingSummary ? <Card className="space-y-5 p-5 text-center sm:p-8">
        <Check className="mx-auto text-emerald-700" size={30}/>
        <div className="flex justify-center gap-6">{ratings.map(value => <div key={value} className={ratingColors[value]}><p className="text-2xl font-semibold tabular-nums">{counts[value]}</p><p className="text-xs">{t(ratingLabels[value])}</p></div>)}</div>
        <p className="text-xs text-muted-foreground">{averageSeconds === null ? t('本轮用时 {0}', formatDuration(totalSeconds)) : t('本轮用时 {0}、平均每题 {1}', formatDuration(totalSeconds), formatDuration(averageSeconds))}</p>
        {remaining.length > 0 && <p className="text-xs text-muted-foreground">{t('跳过或尚未练习 {0} 题', remaining.length)}</p>}
        {rated.length ? <ul className="max-h-[40dvh] divide-y overflow-y-auto text-left">
          {rated.map(id => { const question = byId.get(id)!, rating = session.visits[id].rating!, Icon = ratingIcons[rating];
            return <li key={id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1"><p className="truncate font-mono text-xs text-muted-foreground">{displayCode(question)}</p><p className="line-clamp-2 break-words text-sm">{question.prompt}</p></div>
              <span className={`flex shrink-0 items-center gap-1 text-xs ${ratingColors[rating]}`}><Icon size={14}/>{t(ratingLabels[rating])}</span>
            </li>; })}
        </ul> : <p className="text-sm text-muted-foreground">{t('还没有评级的题目')}</p>}
        {(() => {
          // One primary action; continuing and scheduling sit quietly below it.
          const next = remaining.length > 0 ? <Button variant={weak.length ? 'outline' : 'default'} className="h-11 w-full" disabled={busy} onClick={() => go(!rated.length && item ? session.index : queue.indexOf(remaining[0]))}>{rated.length ? t('继续剩余 {0} 题', remaining.length) : t('继续练习')}</Button>
            : rated.length > 0 && <Button variant={weak.length ? 'outline' : 'default'} className="h-11 w-full" disabled={busy} onClick={() => restart(queue)}>{t('再练一轮')}</Button>;
          const schedule = rated.length > 0 && <DropdownMenu label={t('安排复习')} className="w-full" triggerClassName="w-full" disabled={busy} trigger={<><CalendarPlus size={15}/>{t('安排复习')}<ChevronDown size={14}/></>}>{close => <>
            <DropdownMenuItem onClick={() => { close(); onSchedule({ groupIds: [...new Set(rated.map(id => byId.get(id)!.group_id))], source: '' }); }}>{t('安排复习模块')}</DropdownMenuItem>
            <DropdownMenuItem disabled={!weak.length} onClick={() => { close(); onSchedule({ groupIds: [], source: weak.map(id => displayCode(byId.get(id)!)).join('\n') }); }}>{t('只排卡顿/不会')}</DropdownMenuItem>
          </>}</DropdownMenu>;
          return <div className="flex flex-col gap-2">
            {weak.length > 0 ? <Button className="h-11" disabled={busy} onClick={() => restart(weak)}>{t('只重练卡顿/不会的 {0} 题', weak.length)}</Button> : next}
            {(weak.length > 0 && next || schedule) && <div className={`grid gap-2 ${weak.length > 0 && next && schedule ? 'grid-cols-2' : ''}`}>{weak.length > 0 && next}{schedule}</div>}
          </div>;
        })()}
      </Card> : item && <>
        <FocusCard key={`${session.round}-${item.id}`} company={company} item={item} onPanelChange={setShowAiPanel} drillStop={drillStop} expanded={expanded} onExpanded={setExpanded} flash={!!flash} busy={busy} editing={editing} fieldEditor={fieldEditor} onEdit={() => setEditing(true)} onEditDone={() => setEditing(false)} timing={timing} visit={session.visits[item.id]}
          onTiming={() => setTiming(value => !value)} onStar={onStar}
          onNote={async note => {
            const visit = { ...visitFor(item.id), note };
            // Before a rating there is no record yet, so the note waits for it.
            if (!visit.rating) { keep(item.id, visit); return true; }
            return !!await save(item, visit, visit.rating);
          }}>
        <div className="grid grid-cols-3 gap-2 sm:gap-3" role="group" aria-label={t('本次评级')}>
          {ratings.map(value => { const Icon = ratingIcons[value], active = flash ? flash === value : session.visits[item.id]?.rating === value;
            return <Button key={value} variant="outline" aria-pressed={active} disabled={busy || !!flash || editing} className={`h-16 flex-col !gap-1 !px-2 text-sm sm:flex-row sm:!gap-2 sm:text-base ${ratingColors[value]} ${active ? 'border-2 border-current bg-secondary' : 'bg-background'} ${flash === value ? 'disabled:opacity-100' : ''}`} onClick={() => void rate(value)}><Icon size={18}/>{t(ratingLabels[value])}</Button>; })}
        </div>
        <div className="flex justify-between"><Button variant="ghost" className="h-11 text-xs text-muted-foreground" disabled={busy || !!flash || editing || !session.index} onClick={() => go(session.index - 1)}>{t('上一题')}</Button><Button variant="ghost" className="h-11 text-xs text-muted-foreground" disabled={busy || !!flash || editing} onClick={() => go(session.index + 1)}>{t(session.visits[item.id]?.rating ? '下一题' : '跳过')}</Button></div>
        </FocusCard>
      </>}
    </div>
    <StrategyDrawer open={strategy} onOpenChange={onStrategy}/>
  </dialog>;
}

function FocusCard({ children, company, onPanelChange, item, drillStop, expanded, onExpanded, flash, busy, editing, fieldEditor, onEdit, onEditDone, timing, visit, onTiming, onStar, onNote }: {
  children?: ReactNode; onPanelChange: (show: boolean) => void;
  drillStop: { current: (() => void) | null }; expanded: boolean; onExpanded: (value: boolean) => void; flash: boolean;
  company?: string; item: PracticeItem; busy: boolean; editing: boolean; fieldEditor: FieldEditor; onEdit: () => void; onEditDone: () => void; timing: boolean; visit?: Visit; onTiming: () => void; onStar: (item: PracticeItem) => void; onNote: (note: string) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [hints, setHints] = useState(0), [noting, setNoting] = useState(false), [note, setNote] = useState(visit?.note ?? ''), [kept, setKept] = useState(false);
  const disabled = busy || editing || flash;
  const drill = useDrill(item.prompt, disabled, editing || flash);
  useEffect(() => { drillStop.current = drill.stop; return () => { drillStop.current = null; }; });
  useEffect(() => { if (drill.preferences.auto && !expanded) onExpanded(true); }, [drill.preferences.auto, expanded, onExpanded]);
  const [evalState, setEvalState] = useState<{ status: 'idle' | 'loading' | 'done' | 'error'; result?: DrillEvaluation; error?: string; showTranscript: boolean }>({ status: 'idle', showTranscript: false });
  const evaluationRequest = useRef<AbortController | null>(null), evaluatedBlob = useRef<Blob | null>(null);
  async function evaluate(blob: Blob) {
    evaluationRequest.current?.abort();
    const controller = new AbortController(); evaluationRequest.current = controller;
    evaluatedBlob.current = blob;
    setEvalState({ status: 'loading', showTranscript: false });
    const form = new FormData(); form.append('audio', blob, 'recording'); form.append('itemId', item.id); if (variantOf(item)) form.append('variantId', variantOf(item)!);
    try {
      const response = await fetch('/api/internal/practice/evaluate', { method: 'POST', body: form, signal: controller.signal }).catch(unreachable);
      const body = await response.json().catch(() => null);
      if (!response.ok || !body) throw new Error(body?.error || 'AI 点评服务暂不可用，请重试。');
      if (!controller.signal.aborted) setEvalState({ status: 'done', result: body, showTranscript: false });
    } catch (error) {
      if (!controller.signal.aborted) setEvalState({ status: 'error', error: error instanceof Error ? error.message : 'AI 点评服务暂不可用，请重试。', showTranscript: false });
    }
  }
  useEffect(() => {
    evaluationRequest.current?.abort();
    setEvalState({ status: 'idle', showTranscript: false });
    return () => { evaluationRequest.current?.abort(); };
  }, [drill.recordedBlob]);
  useEffect(() => {
    if (drill.preferences.aiReview && drill.recordedBlob && evaluatedBlob.current !== drill.recordedBlob) void evaluate(drill.recordedBlob);
  }, [drill.preferences.aiReview, drill.recordedBlob]);
  const showAiPanel = drill.preferences.aiReview || evalState.status !== 'idle';
  useEffect(() => { onPanelChange(showAiPanel); }, [showAiPanel, onPanelChange]);
  const activeCountdown = drill.countdown.phase !== 'idle';
  const phaseLabel = { idle: '未开始', prep: '准备', speak: '作答', done: '完成' }[drill.countdown.phase];
  const speedLabels = ['标准 1.0x', '快 1.2x', '更快 1.35x'];
  return <div className={showAiPanel ? "grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,680px)_340px] lg:items-start" : ""}><div className="min-w-0 space-y-4"><Card className="space-y-6 p-5 sm:p-8">
    <div className="flex flex-nowrap items-center justify-between gap-2"><span hidden={editing} title={displayCode(item)} className="min-w-0 truncate font-mono text-sm text-muted-foreground">{displayCode(item)}</span>{item.question_type && <span className="min-w-0 truncate text-xs text-muted-foreground">{item.question_type}</span>}<div className="flex shrink-0 items-center">
      {activeCountdown ? <span className="flex shrink-0 items-center gap-1 whitespace-nowrap px-2"><span className="text-xs font-normal text-muted-foreground">{t(phaseLabel)}</span><span className={`text-xl font-bold tabular-nums ${finalSecondsWarning(drill.countdown, drill.now) ? 'text-red-600' : ''}`}>{Math.ceil(remainingMs(drill.countdown, drill.now) / 1000)}</span></span>
        : <Button variant="ghost" className="h-11 gap-1 px-2 text-xs text-muted-foreground" aria-pressed={timing} aria-label={t('计时器')} title={t('计时器')} onClick={onTiming}><Timer size={17}/>{timing && <Elapsed/>}</Button>}
      <Button variant="ghost" size="icon" className="h-11 w-11" disabled={disabled} aria-label={t('编辑题目')} onClick={onEdit}><Pencil size={16}/></Button>
      <StarButton item={item} busy={disabled} onStar={onStar}/></div></div>
    {editing && <div className="space-y-3"><EditableField item={item} field="code" editor={fieldEditor}/><label className="block space-y-1 text-sm"><span>{t('题目分类')}</span><div onBlur={() => { if (!fieldEditor.get('question_type')?.error) void fieldEditor.save('question_type'); }}><TypeInput value={fieldEditor.get('question_type')?.value ?? item.question_type} onChange={value => { fieldEditor.begin(item, 'question_type'); fieldEditor.change('question_type', value); void fieldEditor.save('question_type'); }}/></div></label><FieldError field="question_type" editor={fieldEditor}/><ItemFields item={item} editor={fieldEditor} busy={busy} onDone={onEditDone}/><Button variant="outline" disabled={busy} onClick={async () => { if (await fieldEditor.flush()) onEditDone(); }}>{t('完成编辑')}</Button></div>}
    {!editing && expanded && drill.preferences.blind && <Button variant="outline" className="h-11 w-full font-normal" aria-expanded={drill.revealed} disabled={disabled} onClick={() => drill.setRevealed(value => !value)}>{t(drill.revealed ? '隐藏题目' : '显示题目')}</Button>}
    <h2 hidden={editing || (expanded && drill.preferences.blind && !drill.revealed)} className="whitespace-pre-wrap break-words py-4 text-center text-xl font-semibold leading-9 sm:text-2xl sm:leading-10">{item.prompt}</h2>
    {company && !editing && <p className="-mt-3 text-center text-xs text-muted-foreground">{variantOf(item) ? t('{0} 版', company) : t('通用回答')}</p>}
    <div className={`rounded-xl border border-border bg-muted/40 ${expanded ? 'p-3 space-y-2.5' : 'px-3 py-1.5'}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <Button variant="ghost" className={`h-8 whitespace-nowrap px-1.5 text-xs ${expanded ? '-ml-1.5 font-medium text-foreground' : 'font-normal text-muted-foreground'}`} aria-expanded={expanded} disabled={disabled} onClick={() => { if (expanded) { drill.stop(); if (drill.preferences.auto) drill.setAuto(false); } onExpanded(!expanded); }}>{t('快反')} {expanded ? '▾' : '▸'}</Button>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <label className={`flex h-8 cursor-pointer items-center text-xs text-muted-foreground ${expanded ? 'gap-1.5' : 'gap-2'}`}><span>{t('自动')}</span><Switch checked={drill.preferences.auto} aria-label={t('自动快反')} disabled={disabled} onClick={() => { const next = !drill.preferences.auto; if (next) onExpanded(true); drill.setAuto(next); }}/></label>
          <label className="flex h-8 cursor-pointer items-center gap-1.5 text-xs text-muted-foreground"><span>{t('AI点评')}</span><Switch checked={drill.preferences.aiReview} aria-label={t('AI点评')} disabled={disabled} onClick={() => drill.setAiReview(!drill.preferences.aiReview)}/></label>
          {expanded && <DropdownMenu label={t('快反设置')} disabled={disabled} className="shrink-0" triggerClassName="h-8 w-8 !p-0 bg-background font-normal" trigger={<Settings2 size={15}/>}>
            {close => <>
              {(['blind', 'oneShot'] as const).map((key, index) => <DropdownMenuItem key={key} disabled={disabled} aria-pressed={drill.preferences[key]} onClick={() => { drill.configure({ ...drill.preferences, [key]: !drill.preferences[key] }); close(); }}><span className="w-4">{drill.preferences[key] ? '✓' : ''}</span>{t(index ? '只听一遍' : '盲听')}</DropdownMenuItem>)}
              <div className="my-1 border-t"/>
              {speedPresets.map((rate, index) => <DropdownMenuItem key={rate} disabled={disabled} aria-pressed={drill.preferences.rate === rate} onClick={() => { drill.configure({ ...drill.preferences, rate }); close(); }}><span className="w-4">{drill.preferences.rate === rate ? '✓' : ''}</span>{t(speedLabels[index])}</DropdownMenuItem>)}
              <div className="my-1 border-t"/>
              {countdownPresets.map(preset => <DropdownMenuItem key={preset} disabled={disabled} aria-pressed={drill.preferences.preset === preset} onClick={() => { drill.configure({ ...drill.preferences, preset }); close(); }}><span className="w-4">{drill.preferences.preset === preset ? '✓' : ''}</span>{t(preset === 'off' ? '关闭' : `${preset.replace('+', 's+')}s`)}</DropdownMenuItem>)}
            </>}
          </DropdownMenu>}
        </div>
      </div>
      {expanded && <>
        <div className="flex flex-nowrap items-center justify-between gap-1">
          <div className="flex flex-nowrap items-center gap-1">
            <Button variant="outline" className="h-8 bg-background shrink-0 !gap-1 !px-1 text-xs font-normal whitespace-nowrap" title={t('日语朗读')} disabled={disabled || (!drill.speaking && (!drill.voice || (drill.preferences.blind && drill.preferences.oneShot && drill.played)))} onClick={() => drill.speaking ? drill.stop() : drill.play()}>{drill.speaking ? <Square size={14}/> : <Play size={14}/>}<span>{t(drill.speaking ? '停止播放' : '朗读')}</span></Button>
            <Button variant="outline" className="h-8 bg-background shrink-0 !gap-1 !px-1 text-xs font-normal whitespace-nowrap" disabled={disabled || drill.requesting} onClick={() => drill.recording ? drill.stopRecording() : void drill.record()}>{drill.recording ? <Square size={14}/> : <Mic size={14}/>}<span className={drill.recording ? 'sr-only sm:not-sr-only' : undefined}>{t(drill.recording ? '停止录音' : '录音')}</span>{drill.recording && <span className="flex items-center gap-1 text-xs tabular-nums text-red-600"><span className="h-2 w-2 rounded-full bg-red-600 animate-pulse"/>{formatDuration(drill.recordingSeconds)}</span>}</Button>
            <Button variant="outline" className="h-8 bg-background shrink-0 !px-1 text-xs font-normal whitespace-nowrap" disabled={disabled || drill.speaking || drill.preferences.preset === 'off'} onClick={activeCountdown && drill.countdown.phase !== 'done' ? drill.skip : drill.start}>{t(activeCountdown && drill.countdown.phase !== 'done' ? '下一阶段' : '倒计时')}</Button>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {(drill.speaking || drill.recording || (activeCountdown && drill.countdown.phase !== 'done')) && <Button variant="ghost" size="icon" className="h-8 w-8 !p-0 text-muted-foreground" aria-label={t('暂停')} title={t('暂停')} disabled={disabled} onClick={drill.pause}><Pause size={15}/></Button>}
            {activeCountdown && <Button variant="ghost" size="icon" className="h-8 w-8 !p-0 text-muted-foreground" aria-label={t('重置')} title={t('重置')} disabled={disabled} onClick={drill.stop}><RotateCcw size={15}/></Button>}
          </div>
        </div>
        <span role="status" className="sr-only">{t(phaseLabel)}</span>
        {!drill.voice && <p role="status" className="text-xs text-muted-foreground">{t('未找到 ja-JP 语音，请安装日语语音包后重试。')}</p>}
        {drill.preferences.blind && drill.preferences.oneShot && drill.played && <p className="text-xs text-muted-foreground">{t('本题已朗读一次。')}</p>}
        {drill.error && <p role="alert" className="text-xs text-red-600">{t(drill.error)}</p>}
        {drill.recorded && <DrillAudioPlayer key={drill.recorded} src={drill.recorded} fallbackDuration={drill.recordedDuration}/>}
      </>}
    </div>
    <div hidden={editing} className="space-y-3">
      {hints < 1 ? <Button variant="outline" className="h-11 w-full" onClick={() => setHints(1)}>{t('显示提示词')}</Button> : <Hint title={t('关键词提示')} text={item.outline} empty={t('暂无要点')}/>}
      {hints < 2 ? (item.script || item.reference_url) && hints > 0 && <Button variant="outline" className="h-11 w-full" onClick={() => setHints(2)}>{t('显示参考稿')}</Button> : <>
        <Hint title={t('参考稿')} text={item.script} empty={t('暂无参考稿')}/>
        {item.reference_url && <a href={item.reference_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm underline underline-offset-4">{t('跳转原稿')}<ExternalLink size={14}/></a>}
      </>}
    </div>
    <div className="space-y-2 border-t pt-3">
      <Button variant="ghost" className="h-9 px-2 text-xs text-muted-foreground" aria-expanded={noting} onClick={() => setNoting(value => !value)}>{t('记备注')}</Button>
      {noting && <form className="flex gap-2" onSubmit={async event => { event.preventDefault(); setKept(await onNote(note)); }}><Input className="h-11 min-w-0 flex-1" autoFocus maxLength={2000} aria-label={t('练习备注（可选）')} placeholder={t('卡壳的词或要点')} value={note} onChange={event => { setNote(event.target.value); setKept(false); }}/><Button className="h-11" variant="outline" disabled={disabled}>{t('保存')}</Button></form>}
      {kept && <p role="status" className="text-xs text-muted-foreground">{t(visit?.rating ? '备注已保存。' : '备注会在本次评级时一起保存，跳过则不保存。')}</p>}
    </div>
  </Card>{children}</div>
    {showAiPanel && <Card aria-label={t('AI 点评')} className="min-w-0 space-y-4 bg-background p-5 lg:sticky lg:top-16">
      <div className="flex items-center justify-between gap-2"><h3 className="text-xs font-medium text-muted-foreground">{t('AI 点评')}</h3>
        {drill.recordedBlob && evalState.status !== 'loading' && <Button variant="ghost" className="h-8 px-2 text-xs font-normal text-muted-foreground" disabled={disabled} onClick={() => void evaluate(drill.recordedBlob!)}>{t(evalState.status === 'done' ? '重新评测' : '立即评测')}</Button>}
      </div>
      <div aria-live="polite">
        {evalState.status === 'idle' && <p className="text-xs leading-6 text-muted-foreground">{t('录完后将对照参考稿给出红黄绿评分与改写建议。')}</p>}
        {evalState.status === 'loading' && <p className="text-xs text-muted-foreground">{t('正在转写并对照参考稿评测…')}</p>}
        {evalState.status === 'error' && <div className="space-y-3"><p role="alert" className="text-xs text-red-600">{t(evalState.error ?? 'AI 点评服务暂不可用，请重试。')}</p><Button variant="outline" className="h-8 text-xs font-normal text-muted-foreground" disabled={disabled || !drill.recordedBlob} onClick={() => void evaluate(drill.recordedBlob!)}>{t('重试')}</Button></div>}
      </div>
      {evalState.status === 'done' && evalState.result && (() => {
        const result = evalState.result;
        const color = { green: 'text-emerald-700', yellow: 'text-amber-600', red: 'text-red-600' }[result.level];
        const dot = { green: 'bg-emerald-600', yellow: 'bg-amber-500', red: 'bg-red-600' }[result.level];
        return <div className="space-y-4 break-words">
          <div className="space-y-2"><div className={`flex items-center gap-2 ${color}`}><span className={`h-2.5 w-2.5 rounded-full ${dot}`}/><span className="text-sm">{t({ green: '过关', yellow: '待打磨', red: '需重练' }[result.level])}</span><span className={`ml-auto text-3xl font-bold tabular-nums ${color}`}>{result.score}</span></div><p className="text-sm text-foreground">{result.verdict}</p></div>
          <section className="space-y-2 border-t pt-4"><h4 className="text-xs font-medium text-muted-foreground">{t('漏掉的要点')}</h4>{result.missing_points.length ? <ul className="list-disc space-y-1 pl-4 text-xs text-foreground">{result.missing_points.map((point, index) => <li key={index}>{point}</li>)}</ul> : <p className="text-xs text-muted-foreground">{t('要点已覆盖')}</p>}</section>
          {result.fixes.length > 0 && <section className="space-y-3 border-t pt-4"><h4 className="text-xs font-medium text-muted-foreground">{t('表达改写')}</h4>{result.fixes.map((fix, index) => <div key={index} className="space-y-0.5 text-xs"><p className="text-muted-foreground">{fix.said}</p><p className="text-foreground">→ {fix.better}</p></div>)}</section>}
          <div className="space-y-3 border-t pt-4"><Button variant="ghost" className="h-8 px-1 text-xs font-normal text-muted-foreground" aria-expanded={evalState.showTranscript} onClick={() => setEvalState(current => ({ ...current, showTranscript: !current.showTranscript }))}>{t(evalState.showTranscript ? '收起转写 ▾' : '查看转写 ▸')}</Button>
            {evalState.showTranscript && <p className="whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-xs leading-6 text-muted-foreground">{result.transcript}</p>}
          </div>
        </div>;
      })()}
    </Card>}
  </div>;
}

function Hint({ title, text, empty }: { title: string; text: string; empty: string }) {
  return <div className="rounded-md border bg-muted/40 p-4"><p className="mb-2 text-xs font-medium text-muted-foreground">{title}</p>{text ? <p className="whitespace-pre-wrap break-words text-sm leading-7">{text}</p> : <p className="text-sm text-muted-foreground">{empty}</p>}</div>;
}

/** Counts up from the moment it appears, so each card starts at zero. */
function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now(), timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 250);
    return () => clearInterval(timer);
  }, []);
  return <span className="tabular-nums">{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</span>;
}

function DrillAudioPlayer({ src, fallbackDuration }: { src: string; fallbackDuration: number }) {
  const { t } = useLanguage();
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false), [currentTime, setCurrentTime] = useState(0), [audioDuration, setAudioDuration] = useState(0);
  useEffect(() => { setPlaying(false); setCurrentTime(0); setAudioDuration(0); }, [src]);
  const total = Number.isFinite(audioDuration) && audioDuration > 0 ? audioDuration : Math.max(1, fallbackDuration);
  return <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-2 py-1">
    <audio ref={audio} hidden src={src} onTimeUpdate={event => setCurrentTime(event.currentTarget.currentTime)}
      onLoadedMetadata={event => setAudioDuration(event.currentTarget.duration)} onDurationChange={event => setAudioDuration(event.currentTarget.duration)}
      onEnded={() => { setPlaying(false); setCurrentTime(0); }} onPause={() => setPlaying(false)} onPlay={() => setPlaying(true)}/>
    <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={t(playing ? '暂停回放' : '回放录音')}
      onClick={() => { if (playing) audio.current?.pause(); else void audio.current?.play().catch(() => setPlaying(false)); }}>{playing ? <Pause size={14}/> : <Play size={14}/>}</Button>
    <input type="range" min={0} max={total} step={0.1} value={Math.min(currentTime, total)} onChange={event => { const next = Number(event.target.value); if (audio.current) audio.current.currentTime = next; setCurrentTime(next); }}
      className="h-1.5 min-w-0 flex-1 accent-foreground cursor-pointer" aria-label={t('回放进度')}/>
    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatDuration(currentTime)} / {formatDuration(total)}</span>
  </div>;
}
