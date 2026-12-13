'use client';

import { useEffect, useState } from 'react';
import { Play, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Textarea } from '../../../components/ui/textarea';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { dateLocale } from '../../../shared/i18n/messages';
import { displayName, fluentProgress, PASS_COUNT, ratingLabels, ratings, type Attempt, type PracticeGroup, type PracticeSet, type Rating, type PracticeItem } from '../domain';
import ItemFields, { EditableField, FieldError, TypeInput, type FieldEditor } from './ItemFields';
import { ProgressDots, ratingColors, ratingIcons, StarButton } from './PracticeViews';

export default function DetailContent({ item, attempts, busy, canPractice, fieldEditor, onStar, onRate, groups, sets = [], footer, onPractice, onChange, companyLabel, extra }: {
  /** Set for a company row: which answer it uses. Category and type are edited in the bank, so their controls hide. */
  companyLabel?: string; extra?: React.ReactNode;
  fieldEditor: FieldEditor; item: PracticeItem; attempts: Attempt[] | null; busy: boolean; canPractice: boolean; onStar: (item: PracticeItem) => void;
  footer?: React.ReactNode; groups: PracticeGroup[]; sets?: PracticeSet[]; onRate: (rating: Rating) => void; onPractice: () => void; onChange: (attemptId: string, changes: Record<string, unknown>) => void;
}) {
  const { t, language } = useLanguage(), [showDeleted, setShowDeleted] = useState(false);
  const dateTime = (value: string) => new Intl.DateTimeFormat(dateLocale(language), { timeZone: 'Asia/Tokyo', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value));
  const active = attempts?.filter(attempt => !attempt.deleted) ?? [], deleted = attempts?.filter(attempt => attempt.deleted) ?? [];
  const { status } = fluentProgress(item);
  const row = (attempt: Attempt) => <AttemptRow key={attempt.id} attempt={attempt} busy={busy} date={dateTime(attempt.created_at)} onChange={changes => onChange(attempt.id, changes)}/>;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2"><EditableField item={item} field="code" editor={fieldEditor}/><div className="flex items-center gap-1">
      <StarButton item={item} busy={busy || !!fieldEditor.draft} onStar={onStar}/><Button className="h-11" disabled={busy || !canPractice} onClick={onPractice}><Play size={14}/>{t('练这一题')}</Button></div></div>
    {companyLabel ? <p className="text-sm text-muted-foreground">{companyLabel}</p> : <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground"><label>{t('大分类')} <select aria-label={t('大分类')} className="ml-1 h-10 max-w-56 rounded-md border border-input bg-background px-3" value={fieldEditor.get('group_id')?.value ?? item.group_id} onChange={event => { fieldEditor.begin(item, 'group_id'); fieldEditor.change('group_id', event.target.value); void fieldEditor.save('group_id'); }}>{new Set(groups.map(group => group.set_id)).size > 1
      ? sets.filter(set => groups.some(group => group.set_id === set.id)).map(set => <optgroup key={set.id} label={displayName(set.name, t)}>{groups.filter(group => group.set_id === set.id).map(group => <option key={group.id} value={group.id}>{displayName(group.name, t)}</option>)}</optgroup>)
      : groups.map(group => <option key={group.id} value={group.id}>{displayName(group.name, t)}</option>)}</select></label><label className="flex items-center gap-2">{t('题目分类')}<div className="w-40" onBlur={() => { if (!fieldEditor.get('question_type')?.error) void fieldEditor.save('question_type'); }}><TypeInput value={fieldEditor.get('question_type')?.value ?? item.question_type} onChange={value => { fieldEditor.begin(item, 'question_type'); fieldEditor.change('question_type', value); void fieldEditor.save('question_type'); }}/></div></label></div>}
    <FieldError field="group_id" editor={fieldEditor}/>
    <FieldError field="question_type" editor={fieldEditor}/>
    <ItemFields item={item} editor={fieldEditor} busy={busy}/>
    {extra}
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-2"><ProgressDots item={item}/>{fluentProgress(item).filled} / {PASS_COUNT}{status !== 'learning' && ` · ${t(status === 'passed' ? '目标达成' : '待复习')}`}</span>
      <span>{t('已练 {0} 次', item.total_count)}</span>
      {ratings.map(value => { const Icon = ratingIcons[value]; return <span key={value} className={`inline-flex items-center gap-1 ${ratingColors[value]}`}><Icon size={12}/>{t(ratingLabels[value])} {item[`${value}_count`]}</span>; })}
    </div>
    <div className="flex items-center gap-1 text-xs text-muted-foreground"><span>{t('记录本次：')}</span>{ratings.map(value => { const Icon = ratingIcons[value]; return <Button key={value} variant="ghost" size="icon" className="h-9 w-9" disabled={busy} aria-label={t(ratingLabels[value])} onClick={() => onRate(value)}><Icon size={15}/></Button>; })}</div>
    {attempts === null ? <p className="text-sm">{t('加载中…')}</p> : !active.length ? <p className="text-sm text-muted-foreground">{t('还没有练习记录。')}</p> : <ul className="divide-y rounded-md border">{active.map(row)}</ul>}
    {deleted.length > 0 && <><button type="button" className="min-h-11 text-xs text-muted-foreground underline underline-offset-4" aria-expanded={showDeleted} onClick={() => setShowDeleted(value => !value)}>{t('查看已删除记录 ({0})', deleted.length)}</button>{showDeleted && <ul className="divide-y rounded-md border bg-muted/40">{deleted.map(row)}</ul>}</>}
    {footer}
  </>;
}

function AttemptRow({ attempt, busy, date, onChange }: { attempt: Attempt; busy: boolean; date: string; onChange: (changes: Record<string, unknown>) => void }) {
  const { t } = useLanguage(), [open, setOpen] = useState(false), [note, setNote] = useState(attempt.note);
  useEffect(() => { setNote(attempt.note); }, [attempt.note]);
  const Icon = attempt.rating ? ratingIcons[attempt.rating] : null;
  return <li className="px-3">
    <div className="flex min-h-11 items-center gap-2 text-sm">
      <span className="shrink-0 tabular-nums">{date}</span>
      <span className={`inline-flex shrink-0 items-center gap-1 ${attempt.rating ? ratingColors[attempt.rating] : 'text-muted-foreground'}`}>{Icon && <Icon size={13}/>}{t(attempt.rating ? ratingLabels[attempt.rating] : '未评级')}</span>
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{attempt.note}</span>
      {attempt.deleted ? <Button variant="ghost" className="h-9 px-2 text-xs" disabled={busy} onClick={() => onChange({ deleted: 0 })}><RotateCcw size={14}/>{t('恢复')}</Button> : <>
        <Button variant="ghost" className="h-9 px-2 text-xs" aria-expanded={open} onClick={() => setOpen(value => !value)}>{t('备注')}</Button>
        <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={t('删除')} title={t('删除')} disabled={busy} onClick={() => { if (window.confirm(t('删除这一条练习记录？其他记录会保留。'))) onChange({ deleted: 1 }); }}><Trash2 size={14}/></Button></>}
    </div>
    {open && !attempt.deleted && <div className="space-y-2 pb-3"><Textarea aria-label={t('练习备注（可选）')} disabled={busy} maxLength={20000} value={note} onChange={event => setNote(event.target.value)}/><Button variant="outline" disabled={busy || note === attempt.note} onClick={() => onChange({ note })}>{t('保存备注')}</Button></div>}
  </li>;
}
