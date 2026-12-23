'use client';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';
import { X } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { MESSAGE_MAX, NAME_MAX } from '../guestbook';
import { Dove, PaperArrow } from './Envelope';

export type LetterText = { message: string; name: string; website: string };
// The envelope pops up, opens, and the paper comes out to be written on. Putting it back closes the envelope
// ('closed'), where a dove waits for the visitor to confirm; only then is the letter sent, sealed and flown to the
// mailbox. guestbook.css draws each phase.
type Phase = 'hidden' | 'shown' | 'open' | 'out' | 'write' | 'insert' | 'tucked' | 'closed' | 'stamp' | 'fly';
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
// How far down the paper is pulled: let go past dropAt and it slides in; at takeAt it slides in without letting go.
const dropAt = 40, takeAt = 90;

/** `send` stores the letter and returns what puts it on the page, which runs once the envelope has landed. */
export default function LetterComposer({ at, mailbox, send, onClose }: { at: { x: number; y: number }; mailbox: RefObject<HTMLButtonElement | null>; send: (text: LetterText) => Promise<() => void>; onClose: () => void }) {
  const { t } = useLanguage();
  const [phase, setPhase] = useState<Phase>('hidden');
  const [message, setMessage] = useState(''), [name, setName] = useState(''), [website, setWebsite] = useState('');
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [shake, setShake] = useState(false);
  const [error, setError] = useState('');
  const [flight, setFlight] = useState('');
  const box = useRef<HTMLDivElement>(null), text = useRef<HTMLTextAreaElement>(null), confirm = useRef<HTMLButtonElement>(null);
  const grab = useRef<{ x: number; y: number; moved: boolean; arrow: boolean } | null>(null);
  const alive = useRef(true), busy = useRef(false);
  const still = useRef(false);
  const play = async (steps: [Phase, number][]) => { for (const [next, ms] of steps) { if (!alive.current) return; setPhase(next); if (!still.current) await wait(ms); } };

  // Kept on screen; on phones near the top, so the keyboard does not cover the paper.
  const [place] = useState(() => {
    const { innerWidth: width, innerHeight: height } = window, lowest = width < 640 ? 350 : height - 120;
    return { left: Math.max(150, Math.min(at.x, width - 150)) - 85, top: Math.max(350, Math.min(at.y, lowest)) - 56 };
  });

  useEffect(() => {
    alive.current = true;
    still.current = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const before = document.activeElement;
    void (async () => {
      if (!still.current) await wait(20);
      await play([['shown', 320], ['open', 380], ['out', 380], ['write', 450]]);
      if (alive.current) text.current?.focus({ preventScroll: true });
    })();
    return () => { alive.current = false; if (before instanceof HTMLElement) before.focus({ preventScroll: true }); };
  }, []);

  function askForText() { setShake(true); text.current?.focus({ preventScroll: true }); }
  async function putIn() {
    if (busy.current || phase !== 'write') return;
    if (!message.trim()) { askForText(); return; }
    busy.current = true;
    setDrag(null); setError('');
    await play([['insert', 720], ['tucked', 60], ['closed', 400]]);
    busy.current = false;
    confirm.current?.focus({ preventScroll: true });
  }
  async function takeOut() {
    await play([['open', 380], ['out', 380], ['write', 450]]);
    busy.current = false;
    if (alive.current) text.current?.focus({ preventScroll: true });
  }
  async function submit() {
    if (busy.current || phase !== 'closed') return;
    busy.current = true;
    const sending = send({ message, name, website }).then(land => ({ land }), (cause: Error) => ({ cause }));
    await play([['stamp', 450]]);
    const result = await sending;
    if ('cause' in result) {
      // The paper comes back out with everything still written on it.
      if (alive.current) setError(result.cause.message);
      return takeOut();
    }
    const from = box.current?.getBoundingClientRect(), to = mailbox.current?.getBoundingClientRect();
    if (from && to) setFlight(`translate(${to.left + to.width / 2 - from.left - from.width / 2}px, ${to.top + to.height / 3 - from.top - from.height / 2}px) scale(.12) rotate(-24deg)`);
    await play([['fly', 1000]]);
    result.land();
    onClose();
  }
  async function cancel() {
    if (busy.current) return;
    busy.current = true;
    if (phase === 'closed') return takeOut();
    await play([['out', 380], ['open', 300], ['shown', 300], ['hidden', 300]]);
    onClose();
  }

  function pull(event: PointerEvent<HTMLDivElement>) {
    const target = event.target as Element;
    if (phase !== 'write' || busy.current || event.button !== 0 || target.closest('textarea,input,.gb-close')) return;
    event.preventDefault();
    if (!message.trim()) { askForText(); return; }
    event.currentTarget.setPointerCapture(event.pointerId);
    grab.current = { x: event.clientX, y: event.clientY, moved: false, arrow: !!target.closest('.gb-send') };
  }
  function follow(event: PointerEvent) {
    const start = grab.current;
    if (!start) return;
    const x = event.clientX - start.x, y = event.clientY - start.y;
    if (Math.hypot(x, y) > 4) start.moved = true;
    if (start.moved && y >= takeAt) { grab.current = null; void putIn(); }
    else if (start.moved) setDrag({ x, y: Math.max(0, y) });
  }
  function release(event: PointerEvent) {
    const start = grab.current;
    if (!start) return;
    grab.current = null;
    const dropped = start.moved ? event.clientY - start.y > dropAt : start.arrow;
    if (event.type === 'pointerup' && dropped) void putIn(); else setDrag(null);
  }

  const paper: CSSProperties | undefined = drag ? { transform: `translate(${drag.x}px, ${drag.y}px) scale(${1 - Math.min(drag.y, 200) / 400})` } : undefined;
  const over = phase === 'insert' || (drag !== null && drag.y > dropAt);
  return <div ref={box} role="dialog" aria-label={t('写一封')} className={`gb-composer gb-is-${phase} ${over ? 'gb-over' : ''}`} style={{ ...place, ...(flight ? { transform: flight } : {}) }}
    onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape' && !event.nativeEvent.isComposing) void cancel(); }}>
    <div className="gb-back" />
    <div className={`gb-paper ${drag ? 'gb-dragging' : ''} ${shake ? 'gb-shake' : ''}`} style={paper} onPointerDown={pull} onPointerMove={follow} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release} onAnimationEnd={() => setShake(false)}>
      <div className="gb-paper-body" inert={phase !== 'write'}>
        <button type="button" className="gb-close" aria-label={t('取消')} onClick={cancel}><X size={14} /></button>
        <textarea ref={text} value={message} maxLength={MESSAGE_MAX} aria-label={t('留言')} aria-describedby="gb-notice" placeholder={t('写点什么吧…')} onChange={event => { setMessage(event.target.value); setError(''); }} />
        <input value={name} maxLength={NAME_MAX} aria-label={t('署名（可不填）')} placeholder={t('署名（可不填）')} onChange={event => setName(event.target.value)} />
        <input className="gb-trap" name="website" value={website} tabIndex={-1} autoComplete="off" aria-hidden="true" onChange={event => setWebsite(event.target.value)} />
        {!error && <p className="gb-notice" id="gb-notice">{t('所有人可见，每日重置后仍会保留')}</p>}
        <p role="alert">{error && t(error)}</p>
        <span className="gb-count">{message.length} / {MESSAGE_MAX}</span>
        {/* A pointer puts it in through the paper's own handlers above; this click is the keyboard's. */}
        <button type="button" className={`gb-send ${message.trim() ? '' : 'gb-idle'}`} aria-label={t('放进信封')} title={t('放进信封')} onClick={event => { if (event.detail === 0) void putIn(); }}><PaperArrow /></button>
      </div>
    </div>
    <div className="gb-front" /><div className="gb-flap" />
    <svg className="gb-seal" viewBox="0 0 22 22" aria-hidden="true"><path d="M11 1l9 5v10l-9 5-9-5V6z" fill="#FFFDF9" /><path d="M11 1l9 5-9 5z" fill="#F0E4DA" /><path d="M2 6l9 5v10l-9-5z" fill="#F7EEE7" /><circle cx="11" cy="11" r="3.4" fill="#D2652E" /></svg>
    <div className="gb-dove" aria-hidden="true" onClick={submit}><Dove /></div>
    <div className="gb-confirm" inert={phase !== 'closed'}>
      <button type="button" onClick={cancel}>{t('取出信纸')}</button>
      <button type="button" ref={confirm} className="gb-go" onClick={submit}>{t('寄出')}</button>
    </div>
  </div>;
}
