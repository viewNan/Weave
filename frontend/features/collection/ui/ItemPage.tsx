'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Archive, ArchiveRestore, ChevronLeft, ChevronRight, Network, Pencil, Sparkles, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { isRough, itemCode, itemPath, trail, type FullItem, type Item } from '../domain';
import { getItem, imageUrl, message, organizeItem, rememberOpened, smallImageUrl, updateItem, type Library } from './client';
import ItemForm from './ItemForm';
import { CopyIcon, Crumbs, focus, home, ListContext, Picture, Site } from './lists';
import TagInput from './TagInput';
import Viewer from './Viewer';

type Props = { code: string; library: Library; beside: Item[]; known: string[]; back: string; changed: () => Promise<void> };
/** An item beside the list it was opened from. The dialog stays while the item in it changes. */
export default function ItemDrawer(props: Props) {
  const { t } = useLanguage(), router = useRouter(), dialog = useRef<HTMLDialogElement>(null), close = () => router.push(props.back, { scroll: false });
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  return <dialog ref={dialog} aria-label={t('详情')} style={{ height: '100dvh', overflowY: 'auto', overscrollBehavior: 'contain' }} className="console-root my-0 ml-auto mr-0 max-h-none w-full max-w-2xl border-0 bg-background p-0 text-foreground backdrop:bg-black/30 sm:border-l"
    onCancel={event => { if (event.target !== event.currentTarget) return; event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}><Details key={props.code} {...props} close={close} /></dialog>;
}

function Details({ code, library, beside, known, changed, close }: Props & { close: () => void }) {
  const { t } = useLanguage(), { href, working } = useContext(ListContext), router = useRouter(), light = library.items.find(entry => itemCode(entry.number) === code), held = useRef<FullItem | null>(null), queue = useRef(Promise.resolve());
  // Lists already hold most of it, so the item shows at once; the long texts follow.
  const [full, setFull] = useState<FullItem | null>(null), item: FullItem | null = full ?? (light ? { ...light, body: '', picture: '', liked: '', origin: '', indexed: true, near: [] } : null), [tags, setTags] = useState<string[] | null>(null);
  const [viewing, setViewing] = useState<number | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [editing, setEditing] = useState(false), edit = useSearchParams().has('edit');
  const setItem = (value: FullItem) => { held.current = value; setFull(value); };
  // An AI app sends the owner here with `?edit` to add a picture. The mark goes, so a reload does not open the form again.
  useEffect(() => { if (edit) { setEditing(true); router.replace(`${home}/${code}`, { scroll: false }); } }, [edit, code, router]);
  const load = useCallback(async () => { try { const loaded = await getItem(code); setItem(loaded); rememberOpened(loaded.number); setError(''); } catch (failure) { setError(message(failure)); } }, [code]);
  const filing = !!light && working.has(light.number);
  useEffect(() => { if (!filing) void load(); }, [load, filing]);
  const at = beside.findIndex(other => other.number === light?.number), previous = at > 0 ? href(beside[at - 1].number) : '', next = at >= 0 && at < beside.length - 1 ? href(beside[at + 1].number) : '';
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const target = event.key === 'ArrowLeft' ? previous : event.key === 'ArrowRight' ? next : '', field = event.target instanceof Element && event.target.closest('input,textarea,select');
      // Not while a window lies over this one.
      if (target && !field && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && document.querySelectorAll('dialog[open]').length === 1) { event.preventDefault(); router.replace(target, { scroll: false }); }
    };
    window.addEventListener('keydown', press); return () => window.removeEventListener('keydown', press);
  }, [previous, next, router]);
  async function change(work: (item: FullItem) => Promise<FullItem>) {
    if (!held.current || busy) return;
    setBusy(true);
    try { await queue.current; setItem(await work(held.current)); setError(''); await changed(); } catch (failure) { setError(message(failure)); } finally { setBusy(false); }
  }
  /** Tags are saved as they are picked, one change after the other, so quick picks do not run into each other. */
  function retag(chosen: string[]) {
    setTags(chosen);
    queue.current = queue.current.then(async () => { if (held.current) try { setItem(await updateItem(held.current, { tags: chosen })); setError(''); await changed(); } catch (failure) { setTags(null); setError(message(failure)); } });
  }
  const step = (target: string, label: string, icon: ReactNode) => target ? <Link href={target} replace scroll={false} aria-label={label} title={label} className={`grid h-10 w-10 place-items-center rounded-md hover:bg-accent md:h-8 md:w-8 ${focus}`}>{icon}</Link> : <span className="grid h-10 w-10 place-items-center opacity-30 md:h-8 md:w-8" aria-hidden="true">{icon}</span>;
  const alert = error && <div role="alert" className="flex items-center gap-3 border-b px-5 py-3 text-sm"><span>{t(error)}</span><Button type="button" variant="outline" size="sm" onClick={() => void load()}>{t('刷新')}</Button></div>;
  const near = item?.near.flatMap(number => library.items.find(other => other.number === number) ?? []).slice(0, 3) ?? [], action = item?.archived ? t('恢复') : t('归档');
  const field = (label: string, content: ReactNode) => <section className="mt-6"><h3 className="mb-2 text-[13px] text-muted-foreground">{label}</h3>{content}</section>;
  return <><div className="sticky top-0 z-10 flex h-14 items-center border-b bg-background px-3">
      {beside.length > 1 && at >= 0 && <>{step(previous, t('上一条'), <ChevronLeft size={18} />)}{step(next, t('下一条'), <ChevronRight size={18} />)}</>}
      <div className="ml-auto flex items-center gap-0.5">{item && <>
        <CopyIcon variant="ghost" text={() => `${location.origin}${itemPath(item.number)}`} label={t('复制链接')} failed={setError} />
        {!item.archived && <Link href={`${home}?view=graph&at=${itemCode(item.number)}`} aria-label={t('在关系图中查看')} title={t('在关系图中查看')} className={`grid h-10 w-10 place-items-center rounded-md hover:bg-accent md:h-8 md:w-8 ${focus}`}><Network size={18} /></Link>}
        <Button type="button" variant="ghost" size="icon" aria-label={t('编辑')} title={t('编辑')} disabled={!full} onClick={() => setEditing(true)}><Pencil size={18} /></Button>
        <Button type="button" variant="ghost" size="icon" aria-label={action} title={action} disabled={busy || !full} onClick={() => void change(now => updateItem(now, { archived: !now.archived }))}>{item.archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}</Button></>}
        <Button type="button" variant="ghost" size="icon" aria-label={t('关闭')} title={t('关闭')} onClick={close}><X size={18} /></Button></div></div>
    {alert}{!item ? !alert && <p className="p-5 text-sm text-muted-foreground">{t('正在打开…')}</p> : <div className="p-5 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-7">
      {item.images.length > 0 && <div className="mb-5 space-y-3">{item.images.map((image, index) => <button key={image.id} type="button" title={t('查看大图')} className={`block w-full cursor-zoom-in rounded-md ${focus}`} onClick={() => setViewing(index)}><img src={imageUrl(image.id)} style={{ backgroundImage: `url(${smallImageUrl(image.id)})` }} alt={item.picture || t('「{0}」的第 {1} 张图', item.title, index + 1)} className="max-h-[70svh] min-h-40 w-full rounded-md border bg-contain bg-center bg-no-repeat object-contain" /></button>)}</div>}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><Crumbs folders={trail(library.folders, item.folder_id)} /><span className="text-[13px] text-muted-foreground">{t('{0}，收藏于 {1}', itemCode(item.number), item.collected_on)}{item.archived ? `，${t('已归档')}` : ''}</span></div>
      <h2 className="mt-3 text-xl font-semibold leading-snug [overflow-wrap:anywhere]">{item.title}</h2>
      {item.url && <a href={item.url} target="_blank" rel="noreferrer" title={item.url} className={`mt-2 inline-flex max-w-full rounded-sm hover:underline ${focus}`}><Site url={item.url} /></a>}
      {item.origin && <p className="mt-2 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{item.origin}</p>}
      {item.summary && <p className="mt-4 whitespace-pre-wrap text-[15px] leading-7 [overflow-wrap:anywhere]">{item.summary}</p>}
      {filing ? <p role="status" className="mt-4 text-sm text-[hsl(var(--ai))]">{t('AI 正在整理…')}</p> : full && !item.archived && isRough(full) && <Button type="button" variant="outline" className="mt-4 !border-transparent !bg-[hsl(var(--ai-soft))] !text-[hsl(var(--ai))]" disabled={busy} onClick={() => void change(now => organizeItem(now.number))}><Sparkles size={16} />{busy ? t('AI 正在整理…') : t('让 AI 补全')}</Button>}
      {item.liked && field(t('喜欢的地方'), <p className="whitespace-pre-wrap text-[15px] leading-7 [overflow-wrap:anywhere]">{item.liked}</p>)}
      {full && !filing && field(t('标签'), <TagInput value={tags ?? item.tags} known={known} onChange={retag} />)}
      {near.length > 0 && field(t('相似内容'), <ul className="grid grid-cols-3 gap-3">{near.map(other => <li key={other.number}><Link href={href(other.number)} scroll={false} className={`block rounded-md text-sm ${focus}`}><Picture item={other} className="mb-1.5 aspect-[4/3] w-full" /><span className="line-clamp-2">{other.title}</span></Link></li>)}</ul>)}
      {item.body && <section className="mt-7 border-t pt-4"><div className="mb-1 flex items-center justify-between"><h3 className="text-sm font-semibold">{item.url ? t('网页原文') : t('全文')}</h3><CopyIcon text={() => item.body} label={t('复制全文')} variant="ghost" failed={setError} /></div>
        <pre className="whitespace-pre-wrap font-sans text-[15px] leading-7 [overflow-wrap:anywhere]">{item.body}</pre></section>}
    </div>}
    {viewing !== null && item && <Viewer images={item.images} start={viewing} alt={item.picture || item.title} close={() => setViewing(null)} />}
    {editing && full && <ItemForm library={library} item={full} known={known} close={() => setEditing(false)} partly={async () => { await load(); await changed(); }} saved={stored => { setEditing(false); setTags(null); setItem(stored); void changed(); }} />}</>;
}
