'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ExternalLink, Pencil, Timer } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { Input } from '../../../components/ui/input';
import { Switch } from '../../../components/ui/switch';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { displayCode, practiceQueue, ratingLabels, ratings, reorderQueue, type PracticeGroup, type PracticeItem, type Rating } from '../domain';
import ItemFields, { EditableField, FieldError, TypeInput, useFieldEditor, type FieldEditor, type SaveItem } from './ItemFields';
import StrategyDrawer from './StrategyDrawer';
import { ratingColors, ratingIcons, StarButton } from './PracticeViews';

/** One card visit. The attempt id is kept so retries and re-ratings correct the same record. */
type Visit = { id: string; day: string; rating?: Rating; note: string };
type Session = { round: number; queue: string[]; index: number; visits: Record<string, Visit> };

export default function FocusMode({ initialQueue, items, groups, day, custom = false, shuffle, busy, error, onShuffle, onSave, onStar, onEditSave, strategy, onStrategy, onExit }: {
  initialQueue: string[]; items: PracticeItem[]; groups: PracticeGroup[]; day: string; custom?: boolean; shuffle: boolean; busy: boolean; error: string;
  onShuffle: (value: boolean) => void; onSave: (body: Record<string, unknown>) => Promise<unknown>;
  onStar: (item: PracticeItem) => void; onEditSave: SaveItem; strategy: boolean; onStrategy: (open: boolean) => void; onExit: () => void;
}) {
  const { t } = useLanguage();
  const fieldEditor = useFieldEditor(onEditSave);
  const [editing, setEditing] = useState(false);
  const exit = async () => { if (await fieldEditor.flush()) onExit(); };
  const dialog = useRef<HTMLDialogElement>(null), advance = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [session, setSession] = useState<Session>({ round: 0, queue: initialQueue, index: 0, visits: {} });
  const [flash, setFlash] = useState<Rating | null>(null), [timing, setTiming] = useState(false);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => { clearTimeout(advance.current); element?.close(); }; }, []);
  // Questions archived elsewhere drop out of the queue.
  const byId = new Map(items.map(item => [item.id, item]));
  const queue = session.queue.filter(id => byId.has(id));
  const item = byId.get(queue[session.index] ?? '');
  useEffect(() => { dialog.current?.scrollTo({ top: 0 }); }, [item?.id]);
  const visitFor = (id: string): Visit => {
    const visit = session.visits[id];
    return visit && visit.day === day ? visit : { id: crypto.randomUUID(), day, note: visit?.note ?? '' };
  };
  const keep = (id: string, visit: Visit) => setSession(current => ({ ...current, visits: { ...current.visits, [id]: visit } }));
  const go = (index: number) => { setFlash(null); setSession(current => ({ ...current, queue, index })); };

  async function save(target: PracticeItem, visit: Visit, rating: Rating) {
    // Remember the attempt id before the request so a retry cannot create a second record.
    keep(target.id, visit);
    const saved = await onSave({ action: 'practice', itemId: target.id, revision: target.revision, day, id: visit.id, rating, note: visit.note });
    if (saved) keep(target.id, { ...visit, rating });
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
    setFlash(null); setSession(current => ({ round: current.round + 1, queue: custom ? ids.filter(id => byId.has(id)) : practiceQueue(bank, shuffle), index: 0, visits: {} }));
  }
  function toggleShuffle() {
    onShuffle(!shuffle);
    setSession(current => ({ ...current, queue: reorderQueue(queue, current.index, items, !shuffle) }));
  }
  const results = queue.map(id => session.visits[id]?.rating);
  const weak = queue.filter(id => ['shaky', 'unknown'].includes(session.visits[id]?.rating ?? ''));
  const groupName = groups.find(group => group.id === item?.group_id)?.name;

  return <dialog ref={dialog} aria-label={t('专注练习')} onCancel={event => { if (event.target === event.currentTarget) { event.preventDefault(); if (strategy) onStrategy(false); else exit(); } }}
    className="console-root m-0 w-screen max-w-none border-0 p-0 text-foreground" style={{ height: '100dvh', maxHeight: '100dvh', overflowY: 'auto', background: 'hsl(var(--muted))' }}>
    <header className="sticky top-0 z-10 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b bg-background px-3 py-2">
      <Button variant="ghost" className="h-11 px-2" onClick={exit}><ArrowLeft size={16}/>{t('退出')}</Button>
      <p className="truncate text-center text-sm font-medium">{item ? <>{groupName} <span className="tabular-nums text-muted-foreground">({session.index + 1} / {queue.length})</span></> : t('本轮结算')}</p>
      <div className="flex items-center gap-1">
        {!custom && <label className="flex h-11 cursor-pointer items-center gap-2 text-xs"><span>{t(shuffle ? '随机' : '顺序')}</span><Switch checked={shuffle} aria-label={t('随机顺序')} disabled={busy || editing || !item} onClick={toggleShuffle}/></label>}
      </div>
    </header>
    <div className="mx-auto w-full max-w-[680px] space-y-4 px-4 pt-6 pb-24 sm:pt-10">
      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-background p-3 text-sm text-destructive">{t(error)}</p>}
      {!item ? <Card className="space-y-5 p-8 text-center">
        <Check className="mx-auto text-emerald-700" size={30}/><h2 className="text-lg font-semibold">{t('本轮练习完成')}</h2>
        <p className="text-sm text-muted-foreground">{t('本轮共 {0} 题', queue.length)}</p>
        <div className="flex justify-center gap-6">{ratings.map(value => <div key={value} className={ratingColors[value]}><p className="text-2xl font-semibold tabular-nums">{results.filter(result => result === value).length}</p><p className="text-xs">{t(ratingLabels[value])}</p></div>)}</div>
        {results.some(result => !result) && <p className="text-xs text-muted-foreground">{t('未评级 {0} 题', results.filter(result => !result).length)}</p>}
        <div className="flex flex-col gap-2">{weak.length > 0 && <Button className="h-11" onClick={() => restart(weak)}>{t('只重练本轮卡顿/不会的 {0} 题', weak.length)}</Button>}<Button variant={weak.length ? 'outline' : 'default'} className="h-11" onClick={exit}>{t('返回列表')}</Button></div>
      </Card> : <>
        <FocusCard key={`${session.round}-${item.id}`} item={item} busy={busy || !!flash} editing={editing} fieldEditor={fieldEditor} onEdit={() => setEditing(true)} onEditDone={() => setEditing(false)} timing={timing} visit={session.visits[item.id]}
          onTiming={() => setTiming(value => !value)} onStar={onStar}
          onNote={async note => {
            const visit = { ...visitFor(item.id), note };
            // Before a rating there is no record yet, so the note waits for it.
            if (!visit.rating) { keep(item.id, visit); return true; }
            return !!await save(item, visit, visit.rating);
          }}/>
        <div className="grid grid-cols-3 gap-2 sm:gap-3" role="group" aria-label={t('本次评级：{0}', item.prompt)}>
          {ratings.map(value => { const Icon = ratingIcons[value], active = flash ? flash === value : session.visits[item.id]?.rating === value;
            return <Button key={value} variant="outline" aria-pressed={active} disabled={busy || !!flash || editing} className={`h-16 gap-2 text-base ${ratingColors[value]} ${active ? 'border-2 border-current bg-secondary' : 'bg-background'} ${flash === value ? 'disabled:opacity-100' : ''}`} onClick={() => void rate(value)}><Icon size={18}/>{t(ratingLabels[value])}</Button>; })}
        </div>
        <div className="flex justify-between"><Button variant="ghost" className="h-11 text-xs text-muted-foreground" disabled={busy || !!flash || editing || !session.index} onClick={() => go(session.index - 1)}>{t('上一题')}</Button><Button variant="ghost" className="h-11 text-xs text-muted-foreground" disabled={busy || !!flash || editing} onClick={() => go(session.index + 1)}>{t(session.visits[item.id]?.rating ? '下一题' : '跳过')}</Button></div>
      </>}
    </div>
    <StrategyDrawer open={strategy} onOpenChange={onStrategy}/>
  </dialog>;
}

function FocusCard({ item, busy, editing, fieldEditor, onEdit, onEditDone, timing, visit, onTiming, onStar, onNote }: {
  item: PracticeItem; busy: boolean; editing: boolean; fieldEditor: FieldEditor; onEdit: () => void; onEditDone: () => void; timing: boolean; visit?: Visit; onTiming: () => void; onStar: (item: PracticeItem) => void; onNote: (note: string) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [hints, setHints] = useState(0), [noting, setNoting] = useState(false), [note, setNote] = useState(visit?.note ?? ''), [kept, setKept] = useState(false);
  return <Card className="space-y-6 p-5 sm:p-8">
    <div className="flex items-center justify-between gap-2"><span hidden={editing} title={displayCode(item)} className="min-w-0 truncate font-mono text-sm text-muted-foreground">{displayCode(item)}</span>{item.question_type && <span className="text-xs text-muted-foreground">{item.question_type}</span>}<div className="flex shrink-0 items-center">
      <Button variant="ghost" className="h-11 gap-1 px-2 text-xs text-muted-foreground" aria-pressed={timing} aria-label={t('计时器')} title={t('计时器')} onClick={onTiming}><Timer size={17}/>{timing && <Elapsed/>}</Button>
      <Button variant="ghost" size="icon" className="h-11 w-11" disabled={busy || editing} aria-label={t('编辑题目')} onClick={onEdit}><Pencil size={16}/></Button>
      <StarButton item={item} busy={busy || editing} onStar={onStar}/></div></div>
    {editing && <div className="space-y-3"><EditableField item={item} field="code" editor={fieldEditor}/><label className="block space-y-1 text-sm"><span>{t('题目分类')}</span><div onBlur={() => { if (!fieldEditor.get('question_type')?.error) void fieldEditor.save('question_type'); }}><TypeInput value={fieldEditor.get('question_type')?.value ?? item.question_type} onChange={value => { fieldEditor.begin(item, 'question_type'); fieldEditor.change('question_type', value); void fieldEditor.save('question_type'); }}/></div></label><FieldError field="question_type" editor={fieldEditor}/><ItemFields item={item} editor={fieldEditor} busy={busy} onDone={onEditDone}/><Button variant="outline" disabled={busy} onClick={async () => { if (await fieldEditor.flush()) onEditDone(); }}>{t('完成编辑')}</Button></div>}
    <h2 hidden={editing} className="whitespace-pre-wrap break-words py-4 text-center text-xl font-semibold leading-9 sm:text-2xl sm:leading-10">{item.prompt}</h2>
    <div hidden={editing} className="space-y-3">
      {hints < 1 ? <Button variant="outline" className="h-11 w-full" onClick={() => setHints(1)}>{t('显示提示词')}</Button> : <Hint title={t('关键词提示')} text={item.outline} empty={t('暂无要点')}/>}
      {hints < 2 ? (item.script || item.reference_url) && hints > 0 && <Button variant="outline" className="h-11 w-full" onClick={() => setHints(2)}>{t('显示参考稿')}</Button> : <>
        <Hint title={t('参考稿')} text={item.script} empty={t('暂无参考稿')}/>
        {item.reference_url && <a href={item.reference_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm underline underline-offset-4">{t('跳转原稿')}<ExternalLink size={14}/></a>}
      </>}
    </div>
    <div className="space-y-2 border-t pt-3">
      <Button variant="ghost" className="h-9 px-2 text-xs text-muted-foreground" aria-expanded={noting} onClick={() => setNoting(value => !value)}>{t('记备注')}</Button>
      {noting && <form className="flex gap-2" onSubmit={async event => { event.preventDefault(); setKept(await onNote(note)); }}><Input className="h-11 min-w-0 flex-1" autoFocus maxLength={2000} aria-label={t('练习备注（可选）')} placeholder={t('卡壳的词或要点')} value={note} onChange={event => { setNote(event.target.value); setKept(false); }}/><Button className="h-11" variant="outline" disabled={busy || editing}>{t('保存')}</Button></form>}
      {kept && <p role="status" className="text-xs text-muted-foreground">{t(visit?.rating ? '备注已保存。' : '备注会在本次评级时一起保存，跳过则不保存。')}</p>}
    </div>
  </Card>;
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
