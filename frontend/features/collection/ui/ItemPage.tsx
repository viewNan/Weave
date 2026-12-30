'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Archive, ArchiveRestore, ChevronLeft, ChevronRight, Network, Pencil } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { groupTags, itemCode, itemPath, trail, type FullItem } from '../domain';
import { getItem, imageUrl, message, rememberOpened, smallImageUrl, updateItem, type Library } from './client';
import ItemForm from './ItemForm';
import { busyElsewhere, CopyIcon, Crumbs, focus, home, iconLink, Picture, tagHref } from './lists';
import Viewer from './Viewer';

export default function ItemPage({ code, library, changed }: { code: string; library: Library; changed: () => Promise<void> }) {
  const { t } = useLanguage(), router = useRouter(), light = library.items.find(entry => itemCode(entry.number) === code);
  // Lists already hold most of it, so the page shows at once; the long texts follow.
  const [full, setItem] = useState<FullItem | null>(null), item: FullItem | null = full ?? (light ? { ...light, body: '', picture: '', liked: '', origin: '', indexed: true, near: [] } : null), [viewing, setViewing] = useState<number | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [editing, setEditing] = useState(false), edit = useSearchParams().has('edit');
  // An AI app sends the owner here with `?edit` to add a picture. The mark goes, so a reload does not open the form again.
  useEffect(() => { if (edit) { setEditing(true); router.replace(`${home}/${code}`); } }, [edit, code, router]);
  const load = useCallback(async () => { try { const loaded = await getItem(code); setItem(loaded); rememberOpened(loaded.number); setError(''); } catch (failure) { setError(message(failure)); } }, [code]);
  useEffect(() => { void load(); }, [load]);
  const beside = light && !light.archived ? library.items.filter(other => !other.archived && other.folder_id === light.folder_id) : [], at = beside.findIndex(other => other.number === light?.number);
  const previous = at > 0 ? itemPath(beside[at - 1].number) : '', next = at >= 0 && at < beside.length - 1 ? itemPath(beside[at + 1].number) : '';
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const target = event.key === 'ArrowLeft' ? previous : event.key === 'ArrowRight' ? next : '';
      if (target && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && !busyElsewhere(event.target)) { event.preventDefault(); router.push(target); }
    };
    window.addEventListener('keydown', press); return () => window.removeEventListener('keydown', press);
  }, [previous, next, router]);
  async function archive(archived: boolean) {
    if (!full || busy) return;
    setBusy(true);
    try { setItem(await updateItem(full, { archived })); setError(''); await changed(); } catch (failure) { setError(message(failure)); } finally { setBusy(false); }
  }
  const alert = error && <div role="alert" className="mb-4 flex items-center gap-3 text-sm"><span>{t(error)}</span><Button type="button" variant="outline" size="sm" onClick={() => void load()}>{t('刷新')}</Button></div>;
  if (!item) return alert || <p className="text-sm text-muted-foreground">{t('正在打开…')}</p>;
  const near = item.near.flatMap(number => library.items.find(other => other.number === number) ?? []).slice(0, 3), action = item.archived ? t('恢复') : t('归档');
  const field = (label: string, content: React.ReactNode) => <div className="mt-5"><h3 className="text-sm text-muted-foreground">{label}</h3>{content}</div>;
  const step = (href: string, label: string, icon: React.ReactNode) => href ? <Link href={href} aria-label={label} title={label} className={`grid h-9 w-9 place-items-center rounded-md hover:bg-accent ${focus}`}>{icon}</Link> : <span className="grid h-9 w-9 place-items-center opacity-30" aria-hidden="true">{icon}</span>;
  return <>{alert}<div className="flex items-center gap-3"><Crumbs folders={trail(library.folders, item.folder_id)} />
    {beside.length > 1 && <div className="ml-auto flex shrink-0 items-center text-sm text-muted-foreground">{step(previous, t('上一条'), <ChevronLeft size={18} />)}<span>{at + 1} / {beside.length}</span>{step(next, t('下一条'), <ChevronRight size={18} />)}</div>}</div>
    <div className={`mt-4 grid gap-6 ${item.images.length ? 'xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] xl:gap-9' : 'max-w-2xl'}`}>
      {!!item.images.length && <div className="space-y-4">{item.images.map((image, index) => <button key={image.id} type="button" title={t('看大图')} className={`block w-full cursor-zoom-in rounded-md ${focus}`} onClick={() => setViewing(index)}><img src={imageUrl(image.id)} style={{ backgroundImage: `url(${smallImageUrl(image.id)})` }} alt={item.picture || t('「{0}」的第 {1} 张图', item.title, index + 1)} className="max-h-[80svh] min-h-40 w-full rounded-md border bg-contain bg-center bg-no-repeat object-contain" /></button>)}</div>}
      <div className="min-w-0">
        <div className="flex items-start gap-2"><h2 className="min-w-0 flex-1 text-xl font-semibold [overflow-wrap:anywhere]">{item.title}</h2>
          <CopyIcon text={() => `${location.origin}${itemPath(item.number)}`} label={t('复制这一页的链接')} failed={setError} />
          {!item.archived && <Link href={`${home}?view=graph&at=${itemCode(item.number)}`} aria-label={t('在网图里看')} title={t('在网图里看')} className={iconLink}><Network size={18} /></Link>}
          <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label={t('编辑')} title={t('编辑')} disabled={!full} onClick={() => setEditing(true)}><Pencil size={18} /></Button>
          <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label={action} title={action} disabled={busy || !full} onClick={() => void archive(!item.archived)}>{item.archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}</Button></div>
        <p className="mt-1 text-sm text-muted-foreground">{t('{0}，{1} 收', itemCode(item.number), item.collected_on)}{item.archived ? `，${t('已归档')}` : ''}</p>
        {item.summary && <p className="mt-4 whitespace-pre-wrap [overflow-wrap:anywhere]">{item.summary}</p>}
        {item.liked && field(t('喜欢哪里'), <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{item.liked}</p>)}
        {(item.url || item.origin) && field(t('来源'), <>{item.url && <a href={item.url} target="_blank" rel="noreferrer" className={`rounded-sm underline underline-offset-4 [overflow-wrap:anywhere] ${focus}`}>{item.url}</a>}{item.origin && <p className="[overflow-wrap:anywhere]">{item.origin}</p>}</>)}
        {!!item.tags.length && field(t('标签'), <ul className="flex flex-wrap gap-x-4 gap-y-1">{groupTags(library.kinds, item.tags).flatMap(group => group.tags).map(tag => <li key={tag}><Link href={tagHref(tag)} className={`rounded-sm underline underline-offset-4 ${focus}`}>{tag}</Link></li>)}</ul>)}
        {!!near.length && field(t('相近的'), <ul className="mt-2 grid grid-cols-3 gap-3">{near.map(other => <li key={other.number}><Link href={itemPath(other.number)} className={`block rounded-md text-sm hover:underline ${focus}`}><Picture item={other} className="mb-1.5 aspect-[4/3] w-full" />{other.title}</Link></li>)}</ul>)}
      </div>
    </div>
    {item.body && <section className="mt-8 max-w-3xl"><div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">{t('全文')}</h3><CopyIcon text={() => item.body} label={t('复制全文')} variant="ghost" failed={setError} /></div>
      <pre className="whitespace-pre-wrap rounded-lg border p-4 font-sans text-sm leading-relaxed [overflow-wrap:anywhere]">{item.body}</pre></section>}
    {viewing !== null && <Viewer images={item.images} start={viewing} alt={item.picture || item.title} close={() => setViewing(null)} />}
    {editing && full && <ItemForm library={library} item={full} folderId={item.folder_id} close={() => setEditing(false)} partly={async () => { await load(); await changed(); }} saved={stored => { setEditing(false); setItem(stored); void changed(); }} />}</>;
}
