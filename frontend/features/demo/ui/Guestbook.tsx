'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { unreachable } from '../../../shared/network';
import { pageName, toPin, toScreen, validPage, type Letter, type Surface } from '../guestbook';
import { Envelope, Mailbox } from './Envelope';
import LetterComposer, { type LetterText } from './LetterComposer';
import './guestbook.css';

const hintKey = 'demo-guestbook-hint-closed', jumpKey = 'demo-guestbook-jump';
const api = '/api/demo/guestbook', consoleInset = 64;
type Point = { x: number; y: number };

// The Console scrolls inside its main area; every other page scrolls as a whole.
const consoleArea = () => document.querySelector<HTMLElement>('.console-main');
function readSurface(): Surface {
  const area = consoleArea(), element = area ?? document.documentElement, box = element.getBoundingClientRect();
  return { left: box.left, top: box.top - (area?.scrollTop ?? 0), width: box.width, height: element.scrollHeight };
}
const readPage = () => (location.pathname.replace(/\/+$/u, '') || '/') + (location.pathname === '/' && /^#island-[a-z]+$/u.test(location.hash) ? location.hash : '');

/** True where a right click or long press must keep its usual meaning: controls, dialogs, the Atlas canvas, selected text. */
function keepsNativeMenu(target: EventTarget | null, { x, y }: Point, touch: boolean) {
  if (!(target instanceof Element) || target.closest('a,button,input,textarea,select,label,summary,[contenteditable="true"],[role="button"],dialog,[aria-modal="true"],.tl-container,.gb')) return true;
  const holds = (range: Range) => [...range.getClientRects()].some(box => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
  const selection = getSelection();
  if (selection && !selection.isCollapsed && holds(selection.getRangeAt(0))) return true;
  // A long press on text selects it.
  return touch && [...target.childNodes].some(node => { if (node.nodeType !== Node.TEXT_NODE) return false; const range = document.createRange(); range.selectNodeContents(node); return holds(range); });
}

async function call<T>(method: string, body?: unknown): Promise<T> {
  const response = await fetch(api, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }).catch(unreachable);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error ?? '数据服务暂不可用，请稍后重试。');
  return result;
}

/** Letters that demo visitors leave anywhere on the page: right click or long press to write, a mailbox to read. */
export default function Guestbook() {
  const { t, language } = useLanguage();
  const [letters, setLetters] = useState<Letter[]>([]);
  // Keys that delete the letters sent since this page loaded. Kept in memory only, so a reload makes a letter final.
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [page, setPage] = useState('');
  const [surface, setSurface] = useState<Surface | null>(null);
  // Where the letter being written opened on screen, and the place it will be pinned to even if the page scrolls meanwhile.
  const [writing, setWriting] = useState<{ at: Point; page: string; pin: Point } | null>(null);
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState(false);
  const [shaking, setShaking] = useState<string | null>(null);
  const [error, setError] = useState('');
  const mailbox = useRef<HTMLButtonElement>(null), drawer = useRef<HTMLDialogElement>(null);
  const inConsole = page.startsWith('/console');

  const load = useCallback(() => call<{ letters: Letter[] }>('GET').then(result => { setLetters(result.letters); setError(''); }, cause => setError(cause.message)), []);
  useEffect(() => { void load(); try { setHint(localStorage.getItem(hintKey) !== '1'); } catch { setHint(true); } }, [load]);

  // Follow the address, including island visits, which only change the hash without a page load.
  useEffect(() => {
    const update = () => setPage(readPage()), navigation = (window as { navigation?: EventTarget }).navigation;
    update();
    window.addEventListener('popstate', update);
    navigation?.addEventListener('currententrychange', update);
    return () => { window.removeEventListener('popstate', update); navigation?.removeEventListener('currententrychange', update); };
  }, []);

  // Pins are drawn over the page, so they follow its scrolling and its size.
  useEffect(() => {
    let frame = 0;
    const update = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => setSurface(readSurface())); };
    update();
    const area = consoleArea() ?? document.body, resized = new ResizeObserver(update);
    for (const element of [area, ...area.children]) resized.observe(element);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => { cancelAnimationFrame(frame); resized.disconnect(); window.removeEventListener('scroll', update, true); window.removeEventListener('resize', update); };
  }, [page]);

  const write = useCallback((at: Point) => {
    const here = readPage();
    if (!validPage(here)) return;
    setOpen(false);
    setWriting(current => current ?? { at, page: here, pin: toPin(at, readSurface(), consoleArea() ? consoleInset : 0) });
  }, []);
  useEffect(() => {
    let timer = 0, start: Point | null = null, touch = false;
    const cancel = () => { clearTimeout(timer); start = null; };
    const menu = (event: MouseEvent) => {
      const point = { x: event.clientX, y: event.clientY };
      if (keepsNativeMenu(event.target, point, touch)) return;
      event.preventDefault(); cancel(); write(point);
    };
    const down = (event: PointerEvent) => {
      cancel();
      touch = event.pointerType === 'touch';
      const point = { x: event.clientX, y: event.clientY };
      if (!touch || !event.isPrimary || keepsNativeMenu(event.target, point, true)) return;
      start = point;
      timer = window.setTimeout(() => {
        // Lifting the finger still sends a click, which would open whatever lies under it.
        const swallow = (click: MouseEvent) => { click.preventDefault(); click.stopPropagation(); };
        const release = () => setTimeout(() => window.removeEventListener('click', swallow, true), 50);
        window.addEventListener('click', swallow, true);
        window.addEventListener('pointerup', release, { once: true });
        window.addEventListener('pointercancel', release, { once: true });
        cancel(); write(point);
      }, 500);
    };
    const move = (event: PointerEvent) => { if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) cancel(); };
    const options = { capture: true, passive: true };
    window.addEventListener('contextmenu', menu, true);
    window.addEventListener('pointerdown', down, options);
    window.addEventListener('pointermove', move, options);
    window.addEventListener('pointerup', cancel, options);
    window.addEventListener('pointercancel', cancel, options);
    return () => {
      cancel();
      window.removeEventListener('contextmenu', menu, true);
      window.removeEventListener('pointerdown', down, options);
      window.removeEventListener('pointermove', move, options);
      window.removeEventListener('pointerup', cancel, options);
      window.removeEventListener('pointercancel', cancel, options);
    };
  }, [write]);

  useEffect(() => { if (open) drawer.current?.showModal(); else drawer.current?.close(); }, [open]);

  const show = useCallback((letter: Letter) => {
    const area = consoleArea();
    (area ?? window).scrollTo({ top: letter.y - (area ?? document.documentElement).clientHeight / 2, behavior: 'instant' });
    setShaking(letter.id);
  }, []);
  // After a jump from another page, the letter to show waits in this tab's storage.
  useEffect(() => {
    if (!page) return;
    let id: string | null = null;
    try { id = sessionStorage.getItem(jumpKey); } catch {}
    const letter = letters.find(item => item.id === id && item.page === page);
    if (letter) { try { sessionStorage.removeItem(jumpKey); } catch {} show(letter); }
  }, [letters, page, show]);
  function jump(letter: Letter) {
    setOpen(false);
    if (letter.page === page) { show(letter); return; }
    try { sessionStorage.setItem(jumpKey, letter.id); } catch {}
    location.assign(letter.page);
  }

  async function send(text: LetterText) {
    const { page: on, pin } = writing!;
    const { letter, deleteKey } = await call<{ letter: Letter; deleteKey: string }>('POST', { page: on, ...pin, ...text });
    return () => { setLetters(current => [letter, ...current.filter(item => item.id !== letter.id)]); setKeys(current => ({ ...current, [letter.id]: deleteKey })); };
  }
  async function remove(letter: Letter) {
    try {
      await call('DELETE', { id: letter.id, deleteKey: keys[letter.id] });
      setLetters(current => current.filter(item => item.id !== letter.id));
      setError('');
    } catch (cause) { setError((cause as Error).message); setOpen(true); }
  }
  const closeWriting = useCallback(() => setWriting(null), []);
  function closeHint() { setHint(false); try { localStorage.setItem(hintKey, '1'); } catch {} }

  if (!page || !validPage(page)) return null;
  const author = (letter: Letter) => letter.name || t('匿名访客');
  const removeButton = (letter: Letter) => keys[letter.id] && <button type="button" className="gb-remove" onClick={() => remove(letter)}><Trash2 size={13} aria-hidden="true" />{t('删除')}</button>;
  return <div className={`gb ${inConsole ? 'gb-console' : ''} ${page === '/console/practice' ? 'gb-raised' : ''}`}>
    {surface && letters.filter(letter => letter.page === page).map(letter => {
      const place = toScreen(letter, surface, window.innerWidth);
      const side = `${place.left > window.innerWidth - 250 ? 'gb-tip-left' : ''} ${place.top > window.innerHeight - 200 ? 'gb-tip-up' : ''}`;
      return <div key={letter.id} className={`gb-pin ${shaking === letter.id ? 'gb-shaking' : ''}`} style={place} onAnimationEnd={event => { if (event.target === event.currentTarget) setShaking(null); }}>
        <button type="button" aria-label={t('{0} 的留言：{1}', author(letter), letter.message)}><Envelope /></button>
        <div className={`gb-tip ${side}`}><b>{author(letter)}</b><p>{letter.message}</p>{removeButton(letter)}</div>
      </div>;
    })}

    {hint && !writing && <div className="gb-hint"><span className="gb-mouse">{t('右键任意位置即可留言')}</span><span className="gb-touch">{t('长按任意位置即可留言')}</span><button type="button" aria-label={t('关闭使用提示')} onClick={closeHint}><X size={13} /></button></div>}

    <button type="button" ref={mailbox} className={`gb-box ${letters.length ? 'gb-has' : ''}`} aria-label={t('打开信箱，共 {0} 条留言', letters.length)} onClick={() => { setOpen(true); void load(); }}>
      <Mailbox />{letters.length > 0 && <span key={letters.length} aria-hidden="true">{letters.length}</span>}
    </button>

    {writing && <LetterComposer at={writing.at} mailbox={mailbox} send={send} onClose={closeWriting} />}

    <dialog ref={drawer} className="gb-drawer" aria-labelledby="gb-title" onClose={() => setOpen(false)} onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="gb-drawer-body">
        <header><h2 id="gb-title">{t('信箱')}</h2><button type="button" className="gb-write" onClick={() => write({ x: window.innerWidth / 2, y: window.innerHeight * .6 })}>{t('写一封')}</button><button type="button" className="gb-close" aria-label={t('关闭')} onClick={() => setOpen(false)}><X size={18} /></button></header>
        {error && <p role="alert" className="gb-error">{t(error)}</p>}
        {!letters.length && !error && <p className="gb-empty">{t('还没有人留言，来写第一封吧。')}</p>}
        <ul>{letters.map(letter => <li key={letter.id}>
          <button type="button" className="gb-letter" onClick={() => jump(letter)}>
            <span className="gb-meta"><b>{author(letter)}</b><time dateTime={letter.created_at}>{new Date(letter.created_at).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })}</time></span>
            <span className="gb-text">{letter.message}</span>
            <span className="gb-page">{t(pageName(letter.page))}</span>
          </button>
          {removeButton(letter)}
        </li>)}</ul>
      </div>
    </dialog>
  </div>;
}
