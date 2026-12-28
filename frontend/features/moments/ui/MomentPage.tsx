'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, Clock, Ellipsis, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { followUpLabels, followUps, invites, isLong, japanToday, kindLabels, kinds, lookBackLabels, lookBacks, lookHints, writtenAt, type FollowUp, type LookBack, type Moment } from '../domain';
import { noteText } from '../export';
import { Sign } from './art';
import CopyButton, { copyFailed } from './CopyButton';
import { dayLabel } from './dates';
import type { Actions } from './Moments';
import { DayInput } from './WritePage';
import s from './moments.module.css';

type Edit = Pick<Moment, 'text' | 'kind' | 'happened_on' | FollowUp>;
/** Words not saved yet. The page above keeps them, so going back does not lose them. */
export type Unsaved = { edit: { base: Moment; value: Edit } | null; answering: { key: FollowUp; text: string } | null; look: { base: string; text: string } | null };
type Props = { moment: Moment; today: string; unsaved?: Unsaved; keep: (unsaved: Unsaved) => void; close: () => void; actions: Actions };

/** One note on its own page, over the list, which stays where it was. */
export default function MomentPage({ moment, today, unsaved, keep, close, actions }: Props) {
  const { language, t } = useLanguage(), written = writtenAt(moment.created_at);
  const ref = useRef<HTMLDialogElement>(null);
  // `base` is what the form started from: only fields changed since then are sent.
  const [edit, setEdit] = useState(unsaved?.edit ?? null), [answering, setAnswering] = useState(unsaved?.answering ?? null), [look, setLook] = useState(unsaved?.look ?? null);
  const [menu, setMenu] = useState(false), [asking, setAsking] = useState(false), [all, setAll] = useState(false), [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  useEffect(() => keep({ edit, answering, look }), [edit, answering, look]);

  async function run(action: () => Promise<void>, done?: () => void) {
    setBusy(true); setError('');
    try { await action(); done?.(); } catch (failure) { setError(failure instanceof Error ? failure.message : ''); }
    setBusy(false);
  }
  function saveEdit() {
    if (!edit) return;
    const fields = Object.fromEntries((['text', 'kind', 'happened_on', ...followUps] as const).filter(key => edit.value[key] !== edit.base[key]).map(key => [key, edit.value[key]]));
    if (Object.keys(fields).length) void run(() => actions.update(moment, fields), () => setEdit(null)); else setEdit(null);
  }
  const change = (fields: Partial<Edit>) => setEdit(value => value && { ...value, value: { ...value.value, ...fields } });
  /** What another device saved meanwhile, shown next to the box that still holds this version. */
  const newer = (now: string, before: string) => now !== before && <p className={s.newer}><b>{t('别处改成了：')}</b>{now || t('（空的）')}</p>;
  const icon = (label: string, shape: React.ReactNode, onClick: () => void) => <button type="button" className={s.icon} aria-label={t(label)} title={t(label)} disabled={busy} onClick={onClick}>{shape}</button>;
  const confirm = (label: string, disabled: boolean, onClick: () => void) => <button type="button" className={`${s.save} ${s.go}`} aria-label={t(label)} title={t(label)} disabled={busy || disabled} onClick={onClick}><Check aria-hidden="true" /></button>;

  function editing({ base, value }: NonNullable<Unsaved['edit']>) {
    return <>
      <textarea className={`${s.fix} ${s.grow}`} aria-label={t('改这一句')} value={value.text} maxLength={10_000} rows={4} autoFocus onFocus={event => event.target.setSelectionRange(event.target.value.length, event.target.value.length)} onChange={event => change({ text: event.target.value })} />
      {newer(moment.text, base.text)}
      <div className={s.tags} role="group" aria-label={t('是哪种事，可以不选')}>{kinds.map(kind => <button key={kind} type="button" aria-pressed={value.kind === kind} onClick={() => change({ kind })}><Sign kind={kind} size={30} />{t(kindLabels[kind])}</button>)}</div>
      {followUps.filter(key => base[key] || moment[key]).map(key => <label key={key} className={s.field}><span>{t(followUpLabels[key])}</span><textarea className={s.fix} rows={2} maxLength={5000} value={value[key]} onChange={event => change({ [key]: event.target.value })} />{newer(moment[key], base[key])}</label>)}
      <div className={s.act}><DayInput day={value.happened_on} today={today} onChange={happened_on => change({ happened_on })} />{icon('不改了', <X aria-hidden="true" />, () => { setError(''); setEdit(null); })}{confirm('改好了', !value.text.trim(), saveEdit)}</div>
    </>;
  }

  const empty = followUps.filter(key => !moment[key] && key !== answering?.key), offered = all ? empty : answering ? [] : empty.slice(0, 1);
  const picked = again ? '' : moment.look_back, words = look?.text ?? moment.look_back_note;
  function pick(value: Exclude<LookBack, ''>) {
    // A second tap takes the choice back, unless words belong to it.
    if (value === picked) { if (!words) void run(() => actions.update(moment, { look_back: '' })); return; }
    // On the same day it corrects the choice; later, or when asked for, the earlier one is kept.
    const look_again = again || (!!moment.look_back && moment.look_back_on !== japanToday());
    void run(() => actions.update(moment, { look_back: value, look_again }), () => { setAgain(false); if (look_again) setLook(null); });
  }
  const reading = () => <>
    <p className={`${s.small} ${s.meta}`}><span>{dayLabel(moment.happened_on, today, language)}{t('，')}{t(kindLabels[moment.kind])}{moment.source === 'ai' && `${t('，')}${t('AI 帮忙记的')}`}</span>
      {/* The day is repeated only when the note was written on another one. */}
      <time dateTime={moment.created_at} title={t('记下的时间')}><Clock role="img" aria-label={t('记下的时间')} />{written.day !== moment.happened_on && `${dayLabel(written.day, today, language)} `}{written.time}</time></p>
    <p className={s.say} data-long={isLong(moment.text)}>{moment.text}</p>
    <dl>{followUps.filter(key => moment[key]).map(key => <div key={key}><dt>{t(followUpLabels[key])}</dt><dd className={key === 'care' ? s.care : undefined}>{moment[key]}</dd></div>)}</dl>
    {answering && <><label className={s.field}><span>{t(followUpLabels[answering.key])}</span><textarea className={s.fix} rows={3} maxLength={5000} autoFocus placeholder={t(invites[answering.key][1])} value={answering.text} onChange={event => setAnswering({ ...answering, text: event.target.value })} /></label>
      {newer(moment[answering.key], '')}
      <div className={s.act}>{icon('算了', <X aria-hidden="true" />, () => { setError(''); setAnswering(null); })}{confirm('记下', !answering.text.trim(), () => void run(() => actions.update(moment, { [answering.key]: answering.text }), () => setAnswering(null)))}</div></>}
    {offered.map(key => <button key={key} type="button" className={s.invite} onClick={() => { setError(''); setAll(false); setAnswering({ key, text: '' }); }}><b><Plus aria-hidden="true" />{t(invites[key][0])}</b><span>{t(invites[key][1])}</span></button>)}
    {!all && !answering && empty.length > 1 && <button type="button" className={s.others} aria-expanded="false" onClick={() => setAll(true)}>{t('还有 {0} 个可以补', empty.length - 1)}<ChevronDown aria-hidden="true" /></button>}
    {moment.kind === 'decision' && <section className={s.back}>
      <header><h3>{t('隔段时间回头看')}</h3>{again ? icon('算了', <X aria-hidden="true" />, () => setAgain(false)) : moment.look_back && <button type="button" className={s.link} disabled={busy} onClick={() => setAgain(true)}>{t('再复盘一次')}</button>}</header>
      <p className={s.small}>{t('现在的想法和当时一样吗？')}</p>
      <div role="group" aria-label={t('现在回头看')}>{lookBacks.map(value => <button key={value} type="button" disabled={busy} aria-pressed={picked === value} onClick={() => pick(value)}>{t(lookBackLabels[value])}</button>)}</div>
      {picked && <><textarea className={s.fix} rows={2} maxLength={5000} aria-label={t(lookHints[picked])} placeholder={t(lookHints[picked])} value={words} onChange={event => setLook({ base: look?.base ?? moment.look_back_note, text: event.target.value })} />
        {look && newer(moment.look_back_note, look.base)}
        {look && look.text !== moment.look_back_note && <div className={s.act}>{icon('算了', <X aria-hidden="true" />, () => { setError(''); setLook(null); })}{confirm('记下', false, () => void run(() => actions.update(moment, { look_back_note: look.text }), () => setLook(null)))}</div>}</>}
      {[...moment.look_back_past].reverse().map((past, index) => {
        const label = past.on ? t('{0}选过「{1}」', dayLabel(past.on, today, language), t(lookBackLabels[past.answer])) : t('之前选过「{0}」', t(lookBackLabels[past.answer]));
        return past.note ? <details key={index}><summary>{label}<ChevronDown aria-hidden="true" /></summary><p>{past.note}</p></details> : <p key={index} className={s.small}>{label}</p>;
      })}
    </section>}
  </>;

  return <dialog ref={ref} className={s.page} aria-label={t('打开的这一条')} onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}><div>
    {/* Stays in sight while a long note scrolls, with the question and the message that belong to it. */}
    <header className={s.top}><div><button type="button" className={s.leave} onClick={close}><ChevronLeft aria-hidden="true" />{t('返回')}</button>
      {!edit && <>{menu && <>{icon('改一改', <Pencil aria-hidden="true" />, () => { setError(''); setMenu(false); setAsking(false); setEdit({ base: moment, value: moment }); })}<CopyButton text={noteText(moment, t)} done={ok => setError(ok ? '' : copyFailed)} />{icon('删掉', <Trash2 aria-hidden="true" />, () => setAsking(true))}</>}
        <button type="button" className={s.icon} aria-label={t('更多')} title={t('更多')} aria-expanded={menu} onClick={() => { setMenu(!menu); setAsking(false); }}><Ellipsis aria-hidden="true" /></button></>}</div>
      {asking && <div className={s.sure} role="alertdialog" aria-label={t('删掉就找不回来了。')}><b>{t('删掉就找不回来了。')}</b>{icon('先留着', <X aria-hidden="true" />, () => setAsking(false))}<button type="button" className={`${s.save} ${s.go}`} aria-label={t('删掉')} title={t('删掉')} autoFocus disabled={busy} onClick={() => void run(() => actions.remove(moment), close)}><Trash2 aria-hidden="true" /></button></div>}
      {error && <p className={s.error} role="alert">{t(error)}</p>}</header>
    {edit ? editing(edit) : reading()}
  </div></dialog>;
}
