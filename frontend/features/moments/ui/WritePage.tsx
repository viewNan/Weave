'use client';
import { useState } from 'react';
import { ArrowUp, RefreshCw, RotateCw, Square, Undo2, X } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { isLong, kindLabels, kinds, prompts } from '../domain';
import { Sign } from './art';
import CopyButton, { copyFailed } from './CopyButton';
import { dayLabel } from './dates';
import type { Draft } from './Moments';
import type { useVoice } from './useVoice';
import s from './moments.module.css';

export function DayInput({ day, today, onChange }: { day: string; today: string; onChange: (day: string) => void }) {
  const { language, t } = useLanguage();
  // The native picker covers the words; browsers that only open it from its own icon get showPicker().
  return <label className={s.date}><span>{day === today ? t('今天') : dayLabel(day, today, language)}</span>
    <input type="date" aria-label={t('哪天的事')} value={day} max={today} required onChange={event => { if (event.target.value && event.target.value <= today) onChange(event.target.value); }}
      onClick={event => { try { event.currentTarget.showPicker(); } catch { /* The browser opens it itself. */ } }} /></label>;
}

type Props = { draft: Draft; setDraft: React.Dispatch<React.SetStateAction<Draft>>; today: string; voice: ReturnType<typeof useVoice>; saving: boolean; error: string; saved: boolean; save: () => void; undo: () => void; more: () => void };
/** One screen for writing, nothing to look at. */
export default function WritePage({ draft, setDraft, today, voice, saving, error, saved, save, undo, more }: Props) {
  const { t } = useLanguage();
  const [prompt, setPrompt] = useState(-1), [uncopied, setUncopied] = useState(false);
  const asking = prompt >= 0;
  const flip = () => setDraft(value => ({ ...value, text: value.other ?? value.text, other: value.text, showing: value.showing === 'raw' ? 'clean' : 'raw' }));
  return <div className={s.write}>
    <h2>{t(asking ? prompts[prompt] : '有什么想记的？')}</h2>
    <div className={s.pad}>
      <textarea data-long={isLong(draft.text)} aria-label={t('记一句')} placeholder={t('一句也行。')} value={draft.text} maxLength={10_000} onChange={event => setDraft(value => ({ ...value, text: event.target.value }))} />
      {draft.showing && draft.text && <p className={s.tidy}>{t(draft.showing === 'clean' ? '去掉了几个“嗯”“那个”，可以直接改。' : '这是没整理过的原话。')}<button type="button" className={s.link} onClick={flip}>{t(draft.showing === 'clean' ? '看原话' : '用整理过的')}</button></p>}
      {(error || voice.error) && <p className={s.error} role="alert">{t(error || voice.error)}{!error && voice.retry && <button type="button" className={s.icon} aria-label={t('再试一次')} title={t('再试一次')} onClick={voice.retry}><RotateCw aria-hidden="true" /></button>}</p>}
      {uncopied && draft.text && <p className={s.error} role="alert">{t(copyFailed)}</p>}
      {voice.state === 'hearing' || voice.state === 'working' ? <div className={s.hear} role="status">
        {voice.state === 'hearing' && <i aria-hidden="true">{Array.from({ length: 7 }, (_, index) => <span key={index} />)}</i>}
        <b>{t(voice.state === 'hearing' ? '在听' : '正在转成文字…')}</b>
        {voice.state === 'hearing' && <button type="button" aria-label={t('说完了')} title={t('说完了')} onClick={voice.stop}><Square fill="currentColor" aria-hidden="true" /></button>}
      </div> : <div className={s.act}>
        <DayInput day={draft.day || today} today={today} onChange={day => setDraft(value => ({ ...value, day: day === today ? '' : day }))} />
        {draft.text.trim() && <CopyButton text={draft.text} done={ok => setUncopied(!ok)} />}
        <button type="button" className={s.mic} aria-label={t('用说的')} disabled={voice.state === 'starting'} onClick={() => void voice.start()}><svg viewBox="0 0 20 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="6.5" y="1.5" width="7" height="13" rx="3.5" /><path d="M2.5 11.5a7.5 7.5 0 0 0 15 0M10 19v3.5" /></svg></button>
        <button type="button" className={`${s.save} ${s.go}`} aria-label={t('记下')} title={t('记下')} disabled={saving || !draft.text.trim()} onClick={() => { setPrompt(-1); save(); }}><ArrowUp aria-hidden="true" /></button>
      </div>}
    </div>
    <div className={s.kind} role="group" aria-label={t('是哪种事，可以不选')}>{kinds.map(kind => <button key={kind} type="button" aria-pressed={draft.kind === kind} onClick={() => setDraft(value => ({ ...value, kind: value.kind === kind ? '' : kind }))}><Sign kind={kind} size={46} /><span>{t(kindLabels[kind])}</span></button>)}</div>
    <div className={s.foot} role="status">
      {saved && !draft.text ? <><span>{t('记下了。')}</span><button type="button" className={s.icon} aria-label={t('撤销')} title={t('撤销')} onClick={undo}><Undo2 aria-hidden="true" /></button><button type="button" onClick={more}>{t('再说几句')}</button></>
        : asking ? <><button type="button" className={s.icon} aria-label={t('换一个问题')} title={t('换一个问题')} onClick={() => setPrompt((prompt + 1) % prompts.length)}><RefreshCw aria-hidden="true" /></button><button type="button" className={s.icon} aria-label={t('算了')} title={t('算了')} onClick={() => setPrompt(-1)}><X aria-hidden="true" /></button></>
        : <button type="button" onClick={() => setPrompt(0)}>{t('不知道写什么？问我一个问题')}</button>}
    </div>
  </div>;
}
