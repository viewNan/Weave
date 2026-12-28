'use client';
import { useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { unreachable } from '../../../shared/network';
import { japanToday, newestFirst, type Kind, type Moment, type MonthAnswers, type MonthRecord } from '../domain';
import ChangePage from './ChangePage';
import MomentPage, { type Unsaved } from './MomentPage';
import MonthForm from './MonthForm';
import TownPage from './TownPage';
import WritePage from './WritePage';
import { useVoice } from './useVoice';
import s from './moments.module.css';

export type Data = { today: string; moments: Moment[]; months: MonthRecord[] };
export class SaveError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}
/** `look_again` keeps the look-back so far next to the new one. */
type Fields = Partial<Omit<Moment, 'id' | 'revision' | 'source' | 'created_at' | 'updated_at' | 'look_back_on' | 'look_back_past'>> & { look_again?: boolean };
export type Actions = { update(moment: Moment, fields: Fields): Promise<void>; remove(moment: Moment): Promise<void> };
/** What is being written. `other` holds the version of a spoken note that is not on screen, with its own edits. */
export type Draft = { id: string; text: string; kind: Kind | ''; day: string; other?: string; showing?: 'clean' | 'raw' };

const url = '/api/internal/moments', draftKey = 'weave-moments-draft';
const emptyDraft = (): Draft => ({ id: crypto.randomUUID(), text: '', kind: '', day: '' });
function readDraft(): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null');
    if (typeof saved?.id === 'string' && typeof saved.text === 'string') return saved;
  } catch { /* No storage or an unreadable draft: start with an empty one. */ }
  return emptyDraft();
}
async function call(body?: object) {
  const response = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' }).catch(unreachable);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new SaveError(result?.error ?? '数据服务暂不可用，请稍后重试。', response.status);
  return result;
}
const message = (failure: unknown) => failure instanceof Error ? failure.message : '数据服务暂不可用，请稍后重试。';

const pages = [
  { key: 'write', label: '记一笔', icon: <path d="M4 20l1-5L16 4l4 4L9 19z" /> },
  { key: 'town', label: '小镇', icon: <path d="M4 11l8-7 8 7v9H4zM10 20v-5h4v5" /> },
  { key: 'change', label: '变化', icon: <path d="M3 19c5 0 5-6 9-7s4-6 9-7M3 19h18" /> },
] as const;
type Page = typeof pages[number]['key'];

export default function Moments() {
  const { t } = useLanguage();
  const [page, setPage] = useState<Page | null>(null), [wide, setWide] = useState(false);
  const [data, setData] = useState<Data | null>(null), [loadError, setLoadError] = useState('');
  const [draft, setDraft] = useState<Draft>({ id: '', text: '', kind: '', day: '' });
  const [saved, setSaved] = useState<Moment | null>(null), [saving, setSaving] = useState(false), [saveError, setSaveError] = useState('');
  const [open, setOpen] = useState(''), [month, setMonth] = useState(''), [filled, setFilled] = useState('');
  const root = useRef<HTMLDivElement>(null), unsaved = useRef<Record<string, Unsaved>>({});
  const today = data?.today ?? japanToday();

  const voice = useVoice(({ raw, clean }) => setDraft(value => {
    const before = value.text.trim() ? `${value.text.trimEnd()}\n` : '';
    return { ...value, text: before + clean, ...(raw === clean ? { other: undefined, showing: undefined } : { other: before + raw, showing: 'clean' as const }) };
  }));

  async function load() {
    setLoadError('');
    try { setData(await call()); } catch (failure) { setLoadError(message(failure)); }
  }
  useEffect(() => {
    // A phone opens on the writing page; a wide screen is mostly for looking back.
    const media = window.matchMedia('(min-width: 1024px)'), resize = () => setWide(media.matches);
    resize(); media.addEventListener('change', resize);
    setDraft(readDraft()); setPage(media.matches ? 'town' : 'write'); void load();
    return () => media.removeEventListener('change', resize);
  }, []);
  // An opened note is a step in the history, so the phone's own way back closes it too.
  useEffect(() => {
    const back = () => setOpen('');
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  /** What was just written can change on its page, so the offer to undo it ends here. */
  function view(id: string) { window.history.pushState(null, ''); setSaved(null); setOpen(id); }
  useEffect(() => {
    if (!draft.id) return;
    try { if (draft.text) sessionStorage.setItem(draftKey, JSON.stringify(draft)); else sessionStorage.removeItem(draftKey); } catch { /* The text is still on screen. */ }
  }, [draft]);

  function go(next: Page) {
    voice.stop(); setSaved(null); setSaveError(''); setFilled(''); setPage(next);
    root.current?.closest('main')?.scrollTo(0, 0);
  }
  const put = (moment: Moment) => setData(value => value && { ...value, moments: [moment, ...value.moments.filter(item => item.id !== moment.id)].sort(newestFirst) });
  const drop = (id: string) => setData(value => value && { ...value, moments: value.moments.filter(item => item.id !== id) });

  async function save() {
    if (saving || !draft.text.trim()) return;
    setSaving(true); setSaveError('');
    try {
      const { moment } = await call({ action: 'add', id: draft.id, text: draft.text, kind: draft.kind || 'other', ...(draft.day ? { happened_on: draft.day } : {}) });
      put(moment); setSaved(moment); setDraft(emptyDraft());
      if (!data) void load();
    } catch (failure) {
      if (failure instanceof SaveError && failure.status === 409) setDraft(value => ({ ...value, id: crypto.randomUUID() }));
      setSaveError(message(failure));
    } finally { setSaving(false); }
  }
  async function undo() {
    if (!saved || saving) return;
    setSaving(true); setSaveError('');
    try {
      await call({ action: 'remove', id: saved.id, revision: saved.revision });
      drop(saved.id); setSaved(null);
      setDraft({ ...emptyDraft(), text: saved.text, kind: saved.kind === 'other' ? '' : saved.kind, day: saved.happened_on === today ? '' : saved.happened_on });
    } catch (failure) { setSaveError(message(failure)); } finally { setSaving(false); }
  }
  /** After a conflict the latest version is loaded, while the form keeps what was typed. */
  async function guarded<T>(run: () => Promise<T>) {
    try { return await run(); } catch (failure) {
      if (failure instanceof SaveError && failure.status === 409) await load();
      throw failure;
    }
  }
  const actions: Actions = {
    update: (moment, fields) => guarded(async () => put((await call({ action: 'update', id: moment.id, revision: moment.revision, ...fields })).moment)),
    remove: moment => guarded(async () => {
      await call({ action: 'remove', id: moment.id, revision: moment.revision }).catch(failure => { if (!(failure instanceof SaveError && failure.status === 404)) throw failure; });
      drop(moment.id);
    }),
  };
  const saveMonth = (key: string, answers: MonthAnswers, revision: number | null) => guarded(async () => {
    const result = (await call({ action: 'month', month: key, answers, revision })).month as MonthRecord;
    setData(value => value && { ...value, months: [...value.months.filter(item => item.month !== key), result].sort((a, b) => a.month.localeCompare(b.month)) });
  });
  const opened = data?.moments.find(moment => moment.id === open);

  if (!page) return <div className={s.root} />;
  if (month && data) return <div className={s.root} ref={root}><MonthForm key={month} month={month} today={today} record={data.months.find(item => item.month === month)} save={saveMonth} close={() => { setFilled(month); setMonth(''); root.current?.closest('main')?.scrollTo(0, 0); }} /></div>;
  return <div className={s.root} ref={root}>
    <nav className={s.nav} aria-label={t('闪光点')}>{pages.map(item => <button key={item.key} type="button" aria-current={page === item.key ? 'page' : undefined} onClick={() => go(item.key)}>
      <svg viewBox="0 0 24 24" width="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{item.icon}</svg>{t(item.label)}</button>)}</nav>
    {page === 'write' ? <WritePage draft={draft} setDraft={setDraft} today={today} voice={voice} saving={saving} error={saveError} saved={!!saved} save={save} undo={undo} more={() => saved && view(saved.id)} />
      : !data ? <p className={s.empty} role="status">{loadError ? <>{t(loadError)}<button type="button" className={s.icon} aria-label={t('重试')} title={t('重试')} onClick={() => void load()}><RotateCw aria-hidden="true" /></button></> : t('加载中…')}</p>
      : page === 'town' ? <TownPage data={data} wide={wide} view={view} />
      : <ChangePage data={data} look={view} fill={setMonth} from={filled} />}
    {opened && <MomentPage key={opened.id} moment={opened} today={today} unsaved={unsaved.current[opened.id]} keep={value => { unsaved.current[opened.id] = value; }} close={() => window.history.back()} actions={actions} />}
  </div>;
}
