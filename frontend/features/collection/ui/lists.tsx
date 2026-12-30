'use client';
import Link from 'next/link';
import { createContext, useContext, useEffect, useState, type DragEvent } from 'react';
import { Check, Copy, FileText, Link2 } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { itemPath, trail, type Folder, type Item } from '../domain';
import { smallImageUrl } from './client';

export const home = '/console/collection';
export const folderHref = (id: string) => `${home}?folder=${encodeURIComponent(id)}`;
export const tagHref = (tag: string) => `${home}?tag=${encodeURIComponent(tag)}`;
export const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
export const iconLink = `grid h-10 w-10 shrink-0 place-items-center rounded-md border border-input hover:bg-accent ${focus}`;
/** Whether a key press or a paste belongs to a field or an open dialog rather than to the page. */
export const busyElsewhere = (target: EventTarget | null) => !!document.querySelector('dialog[open]') || target instanceof Element && !!target.closest('input,textarea,select,[contenteditable]');

/** How lists look and what is selected. `selected` is null outside selection. */
export type Listing = { view: 'pictures' | 'rows'; selected: ReadonlySet<number> | null; toggle: (number: number) => void };
export const ListContext = createContext<Listing>({ view: 'rows', selected: null, toggle: () => {} });
export const dragType = 'application/x-weave-items';

export function Picture({ item, className }: { item: Item; className: string }) {
  if (item.images[0]) return <img src={smallImageUrl(item.images[0].id)} alt="" loading="lazy" draggable={false} className={`rounded-md border bg-muted object-cover ${className}`} />;
  const Icon = item.url ? Link2 : FileText;
  return <span className={`grid place-items-center rounded-md border text-muted-foreground ${className}`}><Icon size={18} aria-hidden="true" /></span>;
}
/** One item in a list: a link that can be dragged onto a folder, or a switch while items are being selected. */
function Entry({ item, className, children }: { item: Item; className: string; children: React.ReactNode }) {
  const { selected, toggle } = useContext(ListContext), on = selected?.has(item.number) ?? false;
  if (selected) return <button type="button" aria-pressed={on} className={`relative w-full text-left ${className} ${on ? 'bg-accent' : ''}`} onClick={() => toggle(item.number)}>
    {children}<span aria-hidden="true" className={`absolute left-2 top-2 grid h-6 w-6 place-items-center rounded-md border ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-slate-400 bg-background'}`}>{on && <Check size={15} />}</span></button>;
  const drag = (event: DragEvent) => { event.dataTransfer.setData(dragType, String(item.number)); event.dataTransfer.effectAllowed = 'copyMove'; };
  return <Link href={itemPath(item.number)} draggable onDragStart={drag} className={className}>{children}</Link>;
}
/** `place`: rows show where each item is filed instead of its tags. */
export function Items({ items, folders, place = false }: { items: Item[]; folders: Folder[]; place?: boolean }) {
  const { view } = useContext(ListContext);
  if (view === 'pictures') return <ul className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(180px,1fr))]">{items.map(item => <li key={item.number}>
    <Entry item={item} className={`block rounded-md text-sm hover:underline ${focus}`}>
      {item.images[0] ? <Picture item={item} className="mb-2 aspect-[4/3] w-full object-[50%_30%]" /> : <span className="mb-2 block aspect-[4/3] w-full overflow-hidden rounded-md border p-3 text-muted-foreground"><span className="line-clamp-4">{item.summary || item.url}</span></span>}
      {item.title}</Entry></li>)}</ul>;
  return <ul className="overflow-hidden rounded-lg border bg-card">{items.map(item => <li key={item.number} className="border-b last:border-b-0">
    <Entry item={item} className={`flex items-center gap-3 p-3 hover:bg-accent focus-visible:ring-inset ${focus}`}>
      <Picture item={item} className="h-14 w-14 shrink-0" />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{item.title}</span><span className="block truncate text-sm text-muted-foreground">{item.summary}</span></span>
      <span className="hidden max-w-[40%] shrink-0 truncate text-sm text-muted-foreground lg:block">{place ? trail(folders, item.folder_id).map(folder => folder.name).join(' / ') : item.tags.slice(0, 3).join('、')}</span>
    </Entry></li>)}</ul>;
}
export function Crumbs({ folders }: { folders: Folder[] }) {
  const { t } = useLanguage();
  return <nav aria-label={t('所在位置')} className="flex min-w-0 flex-wrap gap-x-2 text-sm text-muted-foreground"><Link href={home} className={`rounded-sm hover:text-foreground hover:underline ${focus}`}>{t('收集')}</Link>
    {folders.map(folder => <span key={folder.id} className="flex gap-x-2"><span aria-hidden="true">/</span><Link href={folderHref(folder.id)} className={`rounded-sm hover:text-foreground hover:underline ${focus}`}>{folder.name}</Link></span>)}</nav>;
}
export function CopyIcon({ text, label, variant = 'outline', failed }: { text: () => string; label: string; variant?: 'outline' | 'ghost'; failed: (message: string) => void }) {
  const { t } = useLanguage(), [copied, setCopied] = useState(0);
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(0), 1800); return () => clearTimeout(timer); }, [copied]);
  const copy = async () => { try { await navigator.clipboard.writeText(text()); setCopied(Date.now()); } catch { failed('复制失败，请手动选择文本。'); } };
  return <><Button type="button" variant={variant} size="icon" className="shrink-0" aria-label={label} title={label} onClick={() => void copy()}>{copied ? <Check size={18} /> : <Copy size={18} />}</Button><span className="sr-only" role="status">{copied ? t('已复制。') : ''}</span></>;
}
