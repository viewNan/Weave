'use client';
import Link from 'next/link';
import { createContext, useContext, useEffect, useRef, useState, type DragEvent } from 'react';
import { Check, Copy, FileText, Link2 } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { itemPath, trail, type Folder, type Item } from '../domain';
import { getItem, smallImageUrl } from './client';

export const home = '/console/collection';
export const folderHref = (id: string) => `${home}?folder=${encodeURIComponent(id)}`;
export const tagHref = (tag: string) => `${home}?tag=${encodeURIComponent(tag)}`;
export const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
/** Whether a key press or a paste belongs to a field or an open dialog rather than to the page. */
export const busyElsewhere = (target: EventTarget | null) => !!document.querySelector('dialog[open]') || target instanceof Element && !!target.closest('input,textarea,select,[contenteditable]');

/** How lists look and what is selected. `selected` is null outside selection. `href` opens an item over the list it is in; `working` are the items AI is filing. */
export type Listing = { view: 'pictures' | 'rows'; selected: ReadonlySet<number> | null; toggle: (number: number) => void; href: (number: number) => string; working: ReadonlySet<number>; failed: (message: string) => void };
export const ListContext = createContext<Listing>({ view: 'rows', selected: null, toggle: () => {}, href: itemPath, working: new Set(), failed: () => {} });
export const dragType = 'application/x-weave-items';

export function Picture({ item, className }: { item: Item; className: string }) {
  if (item.images[0]) return <img src={smallImageUrl(item.images[0].id)} alt="" loading="lazy" draggable={false} className={`rounded-md border bg-muted object-cover ${className}`} />;
  const Icon = item.url ? Link2 : FileText;
  return <span className={`grid place-items-center rounded-md border text-muted-foreground ${className}`}><Icon size={18} aria-hidden="true" /></span>;
}
/** One item in a list: a link that can be dragged onto a folder, or a switch while items are being selected. */
function Entry({ item, className, children }: { item: Item; className: string; children: React.ReactNode }) {
  const { view, selected, toggle, href } = useContext(ListContext), on = selected?.has(item.number) ?? false;
  if (selected) return <button type="button" aria-pressed={on} className={`relative w-full text-left ${className} ${on ? 'bg-accent' : ''}`} onClick={() => toggle(item.number)}>
    {children}<span aria-hidden="true" className={`absolute top-2 ${view === 'pictures' ? 'right-2' : 'left-2'} grid h-6 w-6 place-items-center rounded-md border ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background'}`}>{on && <Check size={15} />}</span></button>;
  const drag = (event: DragEvent) => { event.dataTransfer.setData(dragType, String(item.number)); event.dataTransfer.effectAllowed = 'copyMove'; };
  return <Link href={href(item.number)} scroll={false} draggable onDragStart={drag} className={className}>{children}</Link>;
}
/** The address a link leads to, with the sign of the site. */
export function Site({ url }: { url: string }) {
  const [missing, setMissing] = useState(false), { origin, hostname } = new URL(url);
  return <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">{missing ? <Link2 size={14} className="shrink-0" aria-hidden="true" /> : <img src={`${origin}/favicon.ico`} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-3.5 w-3.5 shrink-0 rounded-sm" onError={() => setMissing(true)} />}<span className="truncate">{hostname.replace(/^www\./u, '')}</span></span>;
}
/** One card. A link says where it leads and what it holds, a picture shows itself, a text shows how it starts. */
function Card({ item, kind }: { item: Item; kind: string }) {
  const { t } = useLanguage(), { selected, working, failed } = useContext(ListContext), picture = item.images[0], plain = !picture && !item.url, busy = working.has(item.number);
  const text = busy ? t('AI 正在整理…') : plain ? item.excerpt || item.summary : picture && !item.url ? '' : item.summary.split('\n')[0];
  return <div className="group relative"><Entry item={item} className={`block overflow-hidden rounded-lg border hover:border-foreground/30 ${plain ? 'bg-[hsl(var(--card-tint))]' : 'bg-card'} ${focus}`}>
    {picture && <img src={smallImageUrl(picture.id)} alt="" loading="lazy" draggable={false} className="max-h-[32rem] min-h-20 w-full border-b bg-muted object-cover object-top" />}
    <span className="block p-3 sm:p-3.5">{item.url ? <Site url={item.url} /> : plain && <span className="inline-block rounded bg-[hsl(var(--ai-soft))] px-1.5 py-0.5 text-[12px] leading-4 text-[hsl(var(--ai))]">{kind || t('文字')}</span>}
      <span className={`line-clamp-2 text-sm font-semibold leading-snug ${picture && !item.url ? '' : 'mt-2'}`}>{item.title}</span>
      {text && <span className={`mt-1.5 text-[13px] leading-5 ${busy ? 'text-[hsl(var(--ai))]' : 'text-muted-foreground'} ${plain ? 'line-clamp-5' : 'line-clamp-3'}`}>{text}</span>}
      {picture && !item.url && !busy && item.tags.length > 0 && <span className="mt-1.5 block truncate text-[13px] text-muted-foreground">{item.tags.slice(0, 2).map(tag => `#${tag}`).join(' ')}</span>}</span></Entry>
    {plain && !selected && item.excerpt && <span className="absolute right-2 top-2 rounded-md bg-card opacity-0 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"><CopyIcon variant="ghost" text={async () => (await getItem(String(item.number))).body} label={t('复制全文')} failed={failed} /></span>}</div>;
}
/** Cards of any height in columns of equal width. Items are dealt out one per column, so the order still reads from left to right. */
function Wall({ items, folders }: { items: Item[]; folders: Folder[] }) {
  const box = useRef<HTMLDivElement>(null), [count, setCount] = useState(3);
  useEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([entry]) => setCount(Math.max(2, Math.floor((entry.contentRect.width + 16) / 296))));
    watch.observe(box.current); return () => watch.disconnect();
  }, []);
  return <div ref={box} className="flex items-start gap-3 sm:gap-4">{Array.from({ length: count }, (_, column) => <ul key={column} className="grid min-w-0 flex-1 gap-3 sm:gap-4">{items.filter((_, index) => index % count === column).map(item => <li key={item.number} className="min-w-0"><Card item={item} kind={trail(folders, item.folder_id)[0]?.name ?? ''} /></li>)}</ul>)}</div>;
}
/** `place`: rows show where each item is filed instead of its tags. */
export function Items({ items, folders, place = false }: { items: Item[]; folders: Folder[]; place?: boolean }) {
  const { view } = useContext(ListContext);
  if (view === 'pictures') return <Wall items={items} folders={folders} />;
  return <ul className="-mx-4 border-t sm:-mx-6">{items.map(item => <li key={item.number} className="border-b">
    <Entry item={item} className={`flex items-center gap-3 px-4 py-2 hover:bg-muted focus-visible:ring-inset sm:px-6 ${focus}`}>
      <Picture item={item} className="h-12 w-12 shrink-0" />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{item.title}</span><span className="block truncate text-[13px] text-muted-foreground">{item.summary.split('\n')[0]}</span></span>
      <span className="hidden max-w-[40%] shrink-0 truncate text-[13px] text-muted-foreground lg:block">{place ? trail(folders, item.folder_id).map(folder => folder.name).join(' / ') : item.tags.slice(0, 3).join('、')}</span>
    </Entry></li>)}</ul>;
}
export function Crumbs({ folders }: { folders: Folder[] }) {
  const { t } = useLanguage();
  return <nav aria-label={t('所在位置')} className="flex min-w-0 flex-wrap gap-x-2 text-sm text-muted-foreground"><Link href={home} className={`rounded-sm hover:text-foreground hover:underline ${focus}`}>{t('收集')}</Link>
    {folders.map(folder => <span key={folder.id} className="flex gap-x-2"><span aria-hidden="true">/</span><Link href={folderHref(folder.id)} className={`rounded-sm hover:text-foreground hover:underline ${focus}`}>{folder.name}</Link></span>)}</nav>;
}
export function CopyIcon({ text, label, variant = 'outline', failed }: { text: () => string | Promise<string>; label: string; variant?: 'outline' | 'ghost'; failed: (message: string) => void }) {
  const { t } = useLanguage(), [copied, setCopied] = useState(0);
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(0), 1800); return () => clearTimeout(timer); }, [copied]);
  // A text that still has to be loaded goes in as a promise: Safari allows copying only right at the click.
  const copy = async () => { try { const value = text(); await (typeof value === 'string' ? navigator.clipboard.writeText(value) : navigator.clipboard.write([new ClipboardItem({ 'text/plain': value.then(content => new Blob([content], { type: 'text/plain' })) })])); setCopied(Date.now()); } catch { failed('复制失败，请手动选择文本。'); } };
  return <><Button type="button" variant={variant} size="icon" className="shrink-0" aria-label={label} title={label} onClick={() => void copy()}>{copied ? <Check size={18} /> : <Copy size={18} />}</Button><span className="sr-only" role="status">{copied ? t('已复制。') : ''}</span></>;
}
