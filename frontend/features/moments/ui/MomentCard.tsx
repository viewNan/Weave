'use client';
import { useState } from 'react';
import { Check, Clock, Pencil, RefreshCw, Trash2, X } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { followUpLabels, followUps, kindLabels, kinds, lookBackLabels, lookBacks, writtenAt, type FollowUp, type Moment } from '../domain';
import { noteText } from '../export';
import { Sign } from './art';
import CopyButton, { copyFailed } from './CopyButton';
import { dayLabel } from './dates';
import type { Actions } from './Moments';
import { DayInput } from './WritePage';
import s from './moments.module.css';

/** A note in the list; tapping it opens it in place. */
export default function MomentCard({ moment, today, open, toggle, actions }: { moment: Moment; today: string; open: boolean; toggle: () => void; actions: Actions }) {
  const { language, t } = useLanguage();
  const day = dayLabel(moment.happened_on, today, language), helper = moment.source === 'ai' && `${t('，')}${t('AI 帮忙记的')}`;
  if (open) return <Opened moment={moment} today={today} day={day} toggle={toggle} actions={actions} />;
  return <button type="button" className={s.rec} aria-expanded="false" onClick={toggle}><Sign kind={moment.kind} size={46} ears={!!moment.care} /><span><b>{moment.text}</b><span className={s.small}>{day}{helper}</span></span></button>;
}

type Edit = Pick<Moment, 'text' | 'kind' | 'happened_on' | FollowUp>;
function Opened({ moment, today, day, toggle, actions }: { moment: Moment; today: string; day: string; toggle: () => void; actions: Actions }) {
  const { language, t } = useLanguage(), written = writtenAt(moment.created_at);
  // `base` is what the form started from: only fields changed since then are sent.
  const [edit, setEdit] = useState<{ base: Moment; value: Edit } | null>(null);
  const [answering, setAnswering] = useState<{ key: FollowUp; text: string } | null>(null), [skipped, setSkipped] = useState(0);
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const empty = followUps.filter(key => !moment[key]), next = empty.length ? empty[skipped % empty.length] : null;
  async function run(action: () => Promise<void>, done?: () => void) {
    setBusy(true); setError('');
    try { await action(); done?.(); } catch (failure) { setError(failure instanceof Error ? failure.message : ''); }
    setBusy(false);
  }
  const begin = (more = '') => { setError(''); setAnswering(null); setEdit({ base: moment, value: { ...moment, text: moment.text + more } }); };
  function saveEdit() {
    if (!edit) return;
    const fields = Object.fromEntries((['text', 'kind', 'happened_on', ...followUps] as const).filter(key => edit.value[key] !== edit.base[key]).map(key => [key, edit.value[key]]));
    if (Object.keys(fields).length) void run(() => actions.update(moment, fields), () => setEdit(null)); else setEdit(null);
  }
  const change = (fields: Partial<Edit>) => setEdit(value => value && { ...value, value: { ...value.value, ...fields } });
  /** What another device saved meanwhile, shown next to the box that still holds this version. */
  const newer = (now: string, before: string) => now !== before && <p className={s.newer}><b>{t('别处改成了：')}</b>{now || t('（空的）')}</p>;
  const problem = error && <p className={s.error} role="alert">{t(error)}</p>;

  if (edit) return <article className={s.open}>
    <textarea className={s.fix} aria-label={t('改这一句')} value={edit.value.text} maxLength={10_000} rows={4} autoFocus onFocus={event => event.target.setSelectionRange(event.target.value.length, event.target.value.length)} onChange={event => change({ text: event.target.value })} />
    {newer(moment.text, edit.base.text)}
    <div className={s.tags} role="group" aria-label={t('是哪种事，可以不选')}>{kinds.map(kind => <button key={kind} type="button" aria-pressed={edit.value.kind === kind} onClick={() => change({ kind })}><Sign kind={kind} size={30} />{t(kindLabels[kind])}</button>)}</div>
    {followUps.filter(key => edit.base[key] || moment[key]).map(key => <label key={key} className={s.field}><span>{t(followUpLabels[key])}</span><textarea className={s.fix} rows={2} maxLength={5000} value={edit.value[key]} onChange={event => change({ [key]: event.target.value })} />{newer(moment[key], edit.base[key])}</label>)}
    {problem}
    <div className={s.act}><DayInput day={edit.value.happened_on} today={today} onChange={happened_on => change({ happened_on })} />
      <button type="button" className={s.icon} aria-label={t('不改了')} title={t('不改了')} disabled={busy} onClick={() => { setError(''); setEdit(null); }}><X aria-hidden="true" /></button><button type="button" className={`${s.save} ${s.go}`} aria-label={t('改好了')} title={t('改好了')} disabled={busy || !edit.value.text.trim()} onClick={saveEdit}><Check aria-hidden="true" /></button></div>
  </article>;

  return <article className={s.open}>
    <Sign kind={moment.kind} size={96} ears={!!moment.care} />
    <button type="button" className={s.say} aria-expanded="true" onClick={toggle}>{moment.text}</button>
    <p className={`${s.small} ${s.meta}`}><span>{day}{t('，')}{t(kindLabels[moment.kind])}{moment.source === 'ai' && `${t('，')}${t('AI 帮忙记的')}`}</span>
      {/* The day is repeated only when the note was written on another one. */}
      <time dateTime={moment.created_at} title={t('记下的时间')}><Clock role="img" aria-label={t('记下的时间')} />{written.day !== moment.happened_on && `${dayLabel(written.day, today, language)} `}{written.time}</time></p>
    {asking ? <div className={s.sure} role="alertdialog" aria-label={t('删掉就找不回来了。')}><b>{t('删掉就找不回来了。')}</b><button type="button" className={s.icon} aria-label={t('先留着')} title={t('先留着')} disabled={busy} onClick={() => setAsking(false)}><X aria-hidden="true" /></button><button type="button" className={`${s.save} ${s.go}`} aria-label={t('删掉')} title={t('删掉')} autoFocus disabled={busy} onClick={() => void run(() => actions.remove(moment))}><Trash2 aria-hidden="true" /></button></div>
      : <div className={s.edits}><button type="button" className={s.icon} aria-label={t('改一改')} title={t('改一改')} onClick={() => begin()}><Pencil aria-hidden="true" /></button><CopyButton text={noteText(moment, t)} done={ok => setError(ok ? '' : copyFailed)} /><button type="button" className={s.icon} aria-label={t('删掉')} title={t('删掉')} onClick={() => setAsking(true)}><Trash2 aria-hidden="true" /></button></div>}
    <dl>{followUps.filter(key => moment[key]).map(key => <div key={key}><dt>{t(followUpLabels[key])}</dt><dd className={key === 'care' ? s.care : undefined}>{moment[key]}</dd></div>)}</dl>
    {moment.kind === 'decision' && <div className={s.back} role="group" aria-label={t('现在回头看')}><span>{t('现在回头看')}</span><div>{lookBacks.map(value => <button key={value} type="button" disabled={busy} aria-pressed={moment.look_back === value} onClick={() => void run(() => actions.update(moment, { look_back: moment.look_back === value ? '' : value }))}>{t(lookBackLabels[value])}</button>)}</div></div>}
    {problem}
    {answering ? <div className={s.answer}><label className={s.field}><span>{t(followUpLabels[answering.key])}</span><textarea className={s.fix} rows={3} maxLength={5000} autoFocus value={answering.text} onChange={event => setAnswering({ ...answering, text: event.target.value })} /></label>
      {newer(moment[answering.key], '')}
      <div className={s.act}><button type="button" className={s.icon} aria-label={t('算了')} title={t('算了')} disabled={busy} onClick={() => { setError(''); setAnswering(null); }}><X aria-hidden="true" /></button><button type="button" className={`${s.save} ${s.go}`} aria-label={t('记下')} title={t('记下')} disabled={busy || !answering.text.trim()} onClick={() => void run(() => actions.update(moment, { [answering.key]: answering.text }), () => setAnswering(null))}><Check aria-hidden="true" /></button></div></div>
      : next ? <div className={s.next}><button type="button" onClick={() => { setError(''); setAnswering({ key: next, text: '' }); }}>{t(followUpLabels[next])}</button>{empty.length > 1 && <button type="button" className={s.icon} aria-label={t('换一个问题')} title={t('换一个问题')} onClick={() => setSkipped(skipped + 1)}><RefreshCw aria-hidden="true" /></button>}</div>
      : <div className={s.next}><button type="button" onClick={() => begin('\n')}>{t('又想起什么，接着写')}</button></div>}
  </article>;
}
