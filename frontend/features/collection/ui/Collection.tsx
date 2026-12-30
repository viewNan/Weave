'use client';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { ArrowUpDown, Check, ChevronRight, FolderPlus, FolderTree, LayoutGrid, List, ListChecks, Network, Pencil, Plus, Search, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { DropdownMenu, DropdownMenuItem } from '../../../components/ui/dropdown-menu';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { childFolders, groupTags, itemPath, kindOf, subtree, tagKinds, trail, type Folder, type FullItem, type Hit, type Item, type TagKind } from '../domain';
import { changeMany, getLibrary, message, search, sortTag, type Library } from './client';
import FolderForm from './FolderForm';
import ItemForm from './ItemForm';
import ItemPage from './ItemPage';
import { busyElsewhere, Crumbs, dragType, focus, folderHref, home, iconLink, Items, ListContext, type Listing } from './lists';
import QuickSearch from './QuickSearch';
import SelectionBar from './Selection';
import { useIncoming, type Incoming } from './useIncoming';

const Graph = dynamic(() => import('./Graph'), { ssr: false });
const PAGE = 30, CHIPS = 10, listKey = 'weave-collection-list';
const orders = { newest: '最新的在前', oldest: '最早的在前', name: '按名字' } as const;
type Order = keyof typeof orders;
type Preference = { view?: Listing['view']; order: Order };
type Notice = { text: string; undo?: () => Promise<void> };
function readPreference(): Preference {
  try { const saved = JSON.parse(localStorage.getItem(listKey) ?? '{}'); return { view: ['pictures', 'rows'].includes(saved.view) ? saved.view : undefined, order: saved.order in orders ? saved.order : 'newest' }; } catch { return { order: 'newest' }; }
}

export default function Collection() {
  const { t, language } = useLanguage(), router = useRouter(), params = useSearchParams(), code = usePathname().slice(home.length + 1);
  const folderId = params.get('folder') ?? '', tag = params.get('tag') ?? '', query = params.get('q') ?? '', view = params.get('view') ?? '';
  const [library, setLibrary] = useState<Library | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState<Notice | null>(null), [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<Incoming | null>(null), [folderForm, setFolderForm] = useState<{ folder?: Folder; parent: string | null } | null>(null), [treeOpen, setTreeOpen] = useState(false), [searching, setSearching] = useState(false);
  const [preference, setPreference] = useState<Preference>({ order: 'newest' }), [picked, setPicked] = useState<string[]>([]), [selected, setSelected] = useState<ReadonlySet<number> | null>(null), [limit, setLimit] = useState(PAGE);
  const root = useRef<HTMLDivElement>(null), address = `${code}?${params}`;
  const load = useCallback(async () => { try { setLibrary(await getLibrary()); setError(''); } catch (failure) { setError(message(failure)); } }, []);
  useEffect(() => { void load(); setPreference(readPreference()); }, [load]);
  // The Console scrolls inside its own frame, so a new page has to be brought to the top here.
  useEffect(() => { setTreeOpen(false); setPicked([]); setSelected(null); setLimit(PAGE); root.current?.closest('.console-main')?.scrollTo(0, 0); }, [address]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(null), 8000); return () => clearTimeout(timer); }, [notice]);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) { event.preventDefault(); setSearching(true); }
      if (event.key === '/' && !event.metaKey && !event.ctrlKey && !busyElsewhere(event.target)) { event.preventDefault(); setSearching(true); }
      if (event.key === 'Escape' && !busyElsewhere(event.target)) setSelected(null);
    };
    window.addEventListener('keydown', press); return () => window.removeEventListener('keydown', press);
  }, []);
  const over = useIncoming(!!library && !adding, setAdding);
  const prefer = (change: Partial<Preference>) => { const next = { ...preference, ...change }; setPreference(next); try { localStorage.setItem(listKey, JSON.stringify(next)); } catch { /* It still holds until the page is closed. */ } };

  const live = useMemo(() => library?.items.filter(item => !item.archived) ?? [], [library]);
  const folders = library?.folders ?? [], folder = folders.find(entry => entry.id === folderId), current = library?.items.find(item => itemPath(item.number) === `${home}/${code}`);
  const graph = view === 'graph' && !code, unfiled = live.filter(item => !item.folder_id), archived = library?.items.filter(item => item.archived) ?? [], inArchive = view === 'archived' && !code;
  // What this address holds, before and after the tags picked above the list.
  const inside = folder && subtree(folders, folder.id), has = (item: Item, name: string) => item.tags.some(own => own.toLowerCase() === name.toLowerCase());
  const here = tag ? live.filter(item => has(item, tag)) : view === 'unfiled' ? unfiled : inArchive ? archived : inside ? live.filter(item => item.folder_id && inside.has(item.folder_id)) : live;
  const matching = here.filter(item => picked.every(name => has(item, name)));
  const shown = preference.order === 'newest' ? matching : preference.order === 'oldest' ? matching.toReversed() : matching.toSorted((a, b) => a.title.localeCompare(b.title, language));
  const listView = preference.view ?? (folder ? 'pictures' : 'rows');
  const toggle = (number: number) => setSelected(value => { const next = new Set(value); if (!next.delete(number)) next.add(number); return next; });
  const saved = (item: FullItem) => { setAdding(null); void load(); router.push(itemPath(item.number)); };

  /** Changes several items and offers to take it back. Undoing touches only what this change touched. */
  async function tidy(numbers: number[], change: { folder_id?: string | null; archived?: boolean; add_tags?: string[] }, done: string) {
    const before = library?.items.filter(item => numbers.includes(item.number)) ?? [];
    if (busy || !before.length) return;
    setBusy(true); setNotice(null);
    try {
      const changed = new Set(await changeMany(before, change)), mine = before.filter(item => changed.has(item.number)), missed = before.length - mine.length;
      const undo = async () => {
        const places = change.folder_id === undefined ? [null] : [...new Set(mine.map(item => item.folder_id))];
        for (const place of places) await changeMany((change.folder_id === undefined ? mine : mine.filter(item => item.folder_id === place)).map(item => ({ number: item.number, revision: item.revision + 1 })), change.folder_id === undefined ? { archived: !change.archived } : { folder_id: place });
      };
      setSelected(null);
      setNotice({ text: [mine.length ? t(done, mine.length) : '', missed ? t('有 {0} 条刚在别处改过，没有动。', missed) : ''].filter(Boolean).join(''), undo: mine.length && !change.add_tags ? undo : undefined });
      await load();
    } catch (failure) { setNotice({ text: t(message(failure)) }); } finally { setBusy(false); }
  }
  async function undo() {
    if (!notice?.undo || busy) return;
    setBusy(true);
    try { await notice.undo(); setNotice({ text: t('已撤销。') }); await load(); } catch (failure) { setNotice({ text: t(message(failure)) }); } finally { setBusy(false); }
  }
  const dropped = (target: Folder, event: DragEvent) => {
    const number = Number(event.dataTransfer.getData(dragType)), item = live.find(entry => entry.number === number);
    if (item && item.folder_id !== target.id) void tidy([number], { folder_id: target.id }, '移动了 {0} 条。');
  };

  const controls = <div className="ml-auto flex items-center gap-1">
    <Button type="button" variant="ghost" size="icon" aria-label={listView === 'pictures' ? t('改成列表') : t('改成图片')} title={listView === 'pictures' ? t('改成列表') : t('改成图片')} onClick={() => prefer({ view: listView === 'pictures' ? 'rows' : 'pictures' })}>{listView === 'pictures' ? <List size={18} /> : <LayoutGrid size={18} />}</Button>
    <DropdownMenu label={t('排序')} trigger={<ArrowUpDown size={18} />} triggerClassName="!h-10 w-10 !border-0 !px-0">{closeMenu => (Object.keys(orders) as Order[]).map(order => <DropdownMenuItem key={order} aria-pressed={preference.order === order} onClick={() => { prefer({ order }); closeMenu(); }}><span className="flex-1">{t(orders[order])}</span>{preference.order === order && <Check size={16} />}</DropdownMenuItem>)}</DropdownMenu>
    <Button type="button" variant={selected ? 'secondary' : 'ghost'} size="icon" aria-pressed={!!selected} aria-label={t('选几条来整理')} title={t('选几条来整理')} onClick={() => setSelected(selected ? null : new Set())}><ListChecks size={18} /></Button></div>;
  const counts = new Map<string, number>();
  for (const item of matching) for (const name of item.tags) counts.set(name, (counts.get(name) ?? 0) + 1);
  // Only tags that would narrow the list down.
  const useful = [...counts].filter(([name, count]) => count < matching.length && !picked.includes(name)).sort((a, b) => b[1] - a[1]).map(([name]) => name);
  const chip = (name: string) => { const on = picked.includes(name); return <button key={name} type="button" aria-pressed={on} className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-md px-2.5 text-sm ${focus} ${on ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'}`} onClick={() => setPicked(value => on ? value.filter(other => other !== name) : [...value, name])}>{name}{on && <X size={14} aria-hidden="true" />}</button>; };
  // One row for each thing a tag can be about, so a style never stands between a cat and a season.
  const chips = (picked.length > 0 || here.length > 4 && useful.length > 0) && <div role="group" aria-label={t('按标签筛选')} className="mt-3">{groupTags(library?.kinds ?? {}, [...picked, ...useful]).map(({ kind, tags }) => <div key={kind ?? ''} role="group" aria-label={t(kind ? tagKinds[kind] : '其他')} className="flex items-baseline">
    <span className="w-[4.75rem] shrink-0 text-sm text-muted-foreground" aria-hidden="true">{t(kind ? tagKinds[kind] : '其他')}</span><div className="-mr-4 flex min-w-0 flex-1 gap-1 overflow-x-auto p-0.5 pr-4 sm:mr-0 sm:flex-wrap sm:pr-0.5">{[...new Set([...tags.filter(name => picked.includes(name)), ...tags.slice(0, CHIPS)])].map(chip)}</div></div>)}</div>;

  async function sort(kind: string) {
    setNotice(null);
    try { await sortTag(tag, kind as TagKind | ''); await load(); } catch (failure) { setNotice({ text: t(message(failure)) }); }
  }
  function listed(title: string) {
    return <><div className="flex items-center gap-2"><h2 className="min-w-0 truncate text-lg font-semibold">{title}</h2>{tag && <select aria-label={t('这个标签属于')} title={t('这个标签属于')} value={library ? kindOf(library.kinds, tag) ?? '' : ''} className={`h-9 rounded-md border border-input bg-background px-2 text-sm ${focus}`} onChange={event => void sort(event.target.value)}><option value="">{t('其他')}</option>{Object.entries(tagKinds).map(([kind, name]) => <option key={kind} value={kind}>{t(name)}</option>)}</select>}{!!here.length && controls}</div>{chips}
      <div className="mt-4">{shown.length ? <Items items={shown.slice(0, limit)} folders={folders} place /> : <Empty />}</div>
      {shown.length > limit && <div className="mt-4 text-center"><Button type="button" variant="outline" onClick={() => setLimit(value => value + PAGE)}>{t('再看 {0} 条', Math.min(PAGE, shown.length - limit))}</Button></div>}</>;
  }
  function folderPage(open: Folder) {
    const own = shown.filter(item => item.folder_id === open.id), below = childFolders(folders, open.id);
    return <><Crumbs folders={trail(folders, open.parent_id)} />
      <div className="flex items-center gap-1"><h2 className="min-w-0 truncate text-lg font-semibold">{open.name}</h2><Button type="button" variant="ghost" size="icon" className="shrink-0 text-muted-foreground" aria-label={t('编辑文件夹')} title={t('编辑文件夹')} onClick={() => setFolderForm({ folder: open, parent: open.parent_id })}><Pencil size={16} /></Button>{!!here.length && controls}</div>
      {open.note && <p className="text-sm text-muted-foreground">{open.note}</p>}{chips}
      {!!own.length && <div className="mt-5"><Items items={own} folders={folders} /></div>}
      {below.map(child => { const within = subtree(folders, child.id), found = shown.filter(item => item.folder_id && within.has(item.folder_id));
        if (!found.length && picked.length) return null;
        return <section key={child.id} className="mt-8"><h3 className="mb-3 font-semibold"><Link href={folderHref(child.id)} className={`rounded-sm hover:underline ${focus}`}>{child.name}</Link></h3>{found.length ? <Items items={found} folders={folders} /> : <p className="text-sm text-muted-foreground">{t('还没有东西。')}</p>}</section>; })}
      {!own.length && !below.length && <div className="mt-5"><Empty /></div>}</>;
  }
  function page() {
    if (!library) return null;
    if (code) return <ItemPage key={code} code={code} library={library} changed={load} />;
    if (graph) return <Graph key={params.get('at') ?? ''} folders={folders} items={live} links={library.links} at={params.get('at') ?? ''} />;
    if (query) return <Results key={query} query={query} items={live} folders={folders} />;
    if (tag) return listed(t('标签：{0}', tag));
    if (view === 'unfiled') return listed(t('待整理'));
    if (inArchive) return listed(t('已归档'));
    if (folderId) return folder ? folderPage(folder) : <p className="text-sm text-muted-foreground">{t('这个文件夹已经不在了。')}</p>;
    return listed(t('最近收的'));
  }
  // On the front page and in long lists "all" means what can be seen, never items further down.
  const visible = folder ? shown : shown.slice(0, limit), all = () => setSelected(value => new Set(value?.size === visible.length ? [] : visible.map(item => item.number)));
  const extra = (href: string, label: string, active: boolean) => <Link href={href} aria-current={active ? 'page' : undefined} className={`ml-7 block rounded-md px-2 py-2 text-sm hover:bg-accent lg:py-1.5 ${focus} ${active ? 'bg-accent font-semibold' : 'text-muted-foreground'}`}>{label}</Link>;
  return <ListContext.Provider value={{ view: listView, selected, toggle }}><div ref={root}>
    <header className="flex items-center gap-2 border-b px-4 py-3 sm:px-6">
      <Button type="button" variant="outline" size="icon" className="shrink-0 lg:hidden" aria-label={t('目录')} title={t('目录')} aria-expanded={treeOpen} aria-controls="collection-tree" onClick={() => setTreeOpen(value => !value)}><FolderTree size={18} /></Button>
      <h1 className="m-0 mr-auto whitespace-nowrap text-xl font-semibold leading-normal tracking-normal"><Link href={home} className={`rounded-sm ${focus}`}>{t('收集')}</Link></h1>
      <button type="button" disabled={!library} aria-label={t('搜索收集')} aria-keyshortcuts="Meta+K Control+K /" className={`flex h-10 w-10 shrink-0 items-center justify-center gap-2 rounded-md border border-input text-sm text-muted-foreground hover:bg-accent disabled:opacity-50 sm:w-72 sm:justify-start sm:px-3 ${focus}`} onClick={() => setSearching(true)}><Search size={18} aria-hidden="true" /><span className="hidden min-w-0 flex-1 truncate text-left sm:block">{query || t('搜索')}</span><kbd className="hidden font-sans text-sm sm:block">⌘K</kbd></button>
      <Link href={graph ? home : `${home}?view=graph`} aria-label={graph ? t('看列表') : t('看网图')} title={graph ? t('看列表') : t('看网图')} className={iconLink}>{graph ? <List size={18} /> : <Network size={18} />}</Link>
      <Button type="button" size="icon" className="shrink-0" aria-label={t('收一条')} title={t('收一条')} disabled={!library} onClick={() => setAdding({ files: [], url: '' })}><Plus size={18} /></Button>
    </header>
    {error && <div role="alert" className="flex items-center gap-3 border-b px-4 py-3 text-sm sm:px-6"><span>{t(error)}</span><Button type="button" variant="outline" size="sm" onClick={() => void load()}>{t('重试')}</Button></div>}
    <div className="lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <nav id="collection-tree" aria-label={t('目录')} className={`${treeOpen ? 'block' : 'hidden'} border-b p-3 lg:block lg:min-h-[calc(100svh-8rem)] lg:border-b-0 lg:border-r`}><div className="lg:sticky lg:top-[4.25rem]">
        {library && <><Tree folders={folders} parent={null} current={folder ?? trail(folders, current?.folder_id ?? null).at(-1)} drop={dropped} />
          {!!unfiled.length && extra(`${home}?view=unfiled`, `${t('待整理')} ${unfiled.length}`, view === 'unfiled' && !code)}
          {!!archived.length && extra(`${home}?view=archived`, t('已归档'), inArchive)}
          <Button type="button" variant="ghost" size="icon" className="ml-5 mt-1 text-muted-foreground" aria-label={t('新建文件夹')} title={t('新建文件夹')} onClick={() => setFolderForm({ parent: folder?.id ?? null })}><FolderPlus size={18} /></Button></>}
      </div></nav>
      <div className="min-w-0 px-4 py-6 sm:px-6">{page()}
        {selected && !code && !graph && !query && <SelectionBar count={selected.size} total={visible.length} folders={folders} tags={groupTags(library?.kinds ?? {}, [...new Set(live.flatMap(item => item.tags))]).flatMap(group => group.tags)} archived={inArchive} busy={busy} all={all} close={() => setSelected(null)}
          move={target => void tidy([...selected], { folder_id: target }, '移动了 {0} 条。')} tag={added => void tidy([...selected], { add_tags: added }, '给 {0} 条加了标签。')} archive={() => void tidy([...selected], { archived: !inArchive }, inArchive ? '恢复了 {0} 条。' : '归档了 {0} 条。')} />}
      </div>
    </div>
    {notice && <div role="status" className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex w-max max-w-[calc(100vw_-_2rem)] -translate-x-1/2 items-center gap-3 rounded-md bg-primary py-1.5 pl-4 pr-1.5 text-sm text-primary-foreground"><span className="py-2">{notice.text}</span>{notice.undo && <button type="button" disabled={busy} className="h-9 rounded-md px-3 font-semibold underline underline-offset-4 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" onClick={() => void undo()}>{t('撤销')}</button>}
      <button type="button" aria-label={t('关闭')} title={t('关闭')} className="grid h-9 w-9 place-items-center rounded-md hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" onClick={() => setNotice(null)}><X size={16} /></button></div>}
    {over && <div className="pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-lg border-2 border-dashed border-slate-500 bg-background/90 text-lg font-semibold">{t('放开就收进来')}</div>}
    {searching && library && <QuickSearch library={library} close={() => setSearching(false)} />}
    {adding && library && <ItemForm library={library} folderId={folder?.id ?? null} start={adding} close={() => setAdding(null)} partly={load} saved={saved} />}
    {folderForm && <FolderForm {...folderForm} folders={folders} close={() => setFolderForm(null)} saved={next => { setFolderForm(null); void load(); router.push(next ? folderHref(next) : home); }} />}
  </div></ListContext.Provider>;
}

type Drop = (folder: Folder, event: DragEvent) => void;
function Tree({ folders, parent, current, drop }: { folders: Folder[]; parent: string | null; current?: Folder; drop: Drop }) {
  return <ul className={parent ? 'ml-[13px] border-l pl-1.5' : ''}>{childFolders(folders, parent).map(folder => <Branch key={folder.id} folder={folder} folders={folders} current={current} drop={drop} />)}</ul>;
}
function Branch({ folder, folders, current, drop }: { folder: Folder; folders: Folder[]; current?: Folder; drop: Drop }) {
  const { t } = useLanguage(), [open, setOpen] = useState(true), [over, setOver] = useState(false), nested = childFolders(folders, folder.id).length > 0, active = current?.id === folder.id;
  const holds = (event: DragEvent) => event.dataTransfer.types.includes(dragType);
  return <li><div className="flex items-center">
    {nested ? <button type="button" aria-expanded={open} aria-label={open ? t('收起「{0}」', folder.name) : t('展开「{0}」', folder.name)} className={`grid h-9 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent lg:h-8 ${focus}`} onClick={() => setOpen(value => !value)}><ChevronRight size={15} className={`transition-transform ${open ? 'rotate-90' : ''}`} /></button> : <span className="w-7 shrink-0" />}
    <Link href={folderHref(folder.id)} draggable={false} aria-current={active ? 'page' : undefined} className={`min-w-0 flex-1 truncate rounded-md px-2 py-2 text-sm hover:bg-accent lg:py-1.5 ${focus} ${active ? 'bg-accent font-semibold' : ''} ${over ? 'bg-accent ring-2 ring-ring' : ''}`}
      onDragOver={event => { if (holds(event)) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={event => { setOver(false); if (holds(event)) { event.preventDefault(); drop(folder, event); } }}>{folder.name}</Link>
  </div>{nested && open && <Tree folders={folders} parent={folder.id} current={current} drop={drop} />}</li>;
}

function Empty() {
  const { t } = useLanguage();
  return <p className="text-sm text-muted-foreground">{t('还没有东西。跟 AI 说「收一下这个」，合适的会放到这里。')}</p>;
}
function Results({ query, items, folders }: { query: string; items: Item[]; folders: Folder[] }) {
  const { t } = useLanguage(), [result, setResult] = useState<{ hits: Hit[]; meaning: boolean } | null>(null), [error, setError] = useState('');
  useEffect(() => { let current = true; search(query).then(found => { if (current) setResult(found); }, failure => { if (current) setError(message(failure)); }); return () => { current = false; }; }, [query]);
  const found = result?.hits.flatMap(hit => items.find(item => item.number === hit.number) ?? []) ?? [];
  return <><h2 className="mb-4 text-lg font-semibold">{t('搜「{0}」', query)}</h2><div aria-live="polite">
    {error ? <p role="alert" className="text-sm">{t(error)}</p> : !result ? <p className="text-sm text-muted-foreground">{t('正在找…')}</p> : <>
      {!result.meaning && <p className="mb-3 text-sm text-muted-foreground">{t('按意思找暂时用不了，下面只按字找。')}</p>}
      {found.length ? <Items items={found} folders={folders} place /> : <p className="text-sm text-muted-foreground">{t('没找到。换个说法试试。')}</p>}</>}</div></>;
}
