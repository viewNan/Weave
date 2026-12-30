'use client';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Archive, Check, ChevronDown, LayoutGrid, List, ListChecks, Network, Pencil, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { PageActions } from '../../../components/PageActions';
import { Button } from '../../../components/ui/button';
import { DropdownMenu, DropdownMenuItem } from '../../../components/ui/dropdown-menu';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { childFolders, itemPath, subtree, trail, urlKey, MAX_IMAGES, type Folder, type FullItem, type Hit, type Item } from '../domain';
import { changeMany, getLibrary, message, organizeItem, search, type Library } from './client';
import FolderForm from './FolderForm';
import ItemDrawer from './ItemPage';
import { busyElsewhere, Crumbs, dragType, focus, folderHref, home, Items, ListContext, type Listing } from './lists';
import QuickAdd, { draftUrl, isPicture, store, type Draft } from './QuickAdd';
import QuickSearch from './QuickSearch';
import SelectionBar from './Selection';
import { useIncoming } from './useIncoming';

const Graph = dynamic(() => import('./Graph'), { ssr: false });
const PAGE = 30, listKey = 'weave-collection-list';
const orders = { newest: '从新到旧', oldest: '从旧到新', name: '按名称' } as const;
type Order = keyof typeof orders;
type Preference = { view?: Listing['view']; order: Order };
type Notice = { text: string; undo?: () => Promise<void> };
function readPreference(): Preference {
  try { const saved = JSON.parse(localStorage.getItem(listKey) ?? '{}'); return { view: ['pictures', 'rows'].includes(saved.view) ? saved.view : undefined, order: saved.order in orders ? saved.order : 'newest' }; } catch { return { order: 'newest' }; }
}

export default function Collection() {
  const { t, language } = useLanguage(), router = useRouter(), params = useSearchParams(), list = params.toString(), code = usePathname().slice(home.length + 1);
  const folderId = params.get('folder') ?? '', tagged = params.getAll('tag'), query = params.get('q') ?? '', view = params.get('view') ?? '';
  const [library, setLibrary] = useState<Library | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState<Notice | null>(null), [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<{ draft: Draft; problem?: string } | null>(null), [working, setWorking] = useState<ReadonlySet<number>>(new Set()), [folderForm, setFolderForm] = useState<{ folder?: Folder; parent: string | null } | null>(null), [searching, setSearching] = useState(false);
  const [preference, setPreference] = useState<Preference>({ order: 'newest' }), [selected, setSelected] = useState<ReadonlySet<number> | null>(null), [limit, setLimit] = useState(PAGE);
  const root = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => { try { const next = await getLibrary(); setLibrary(next); setError(''); return next; } catch (failure) { setError(message(failure)); } }, []);
  useEffect(() => { void load(); setPreference(readPreference()); }, [load]);
  // The Console scrolls inside its own frame, so a new list has to be brought to the top here. Opening an item leaves the list where it is.
  useEffect(() => { setSelected(null); setLimit(PAGE); root.current?.closest('.console-main')?.scrollTo(0, 0); }, [list]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(null), 8000); return () => clearTimeout(timer); }, [notice]);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) { event.preventDefault(); setSearching(true); }
      if (event.key === '/' && !event.metaKey && !event.ctrlKey && !busyElsewhere(event.target)) { event.preventDefault(); setSearching(true); }
      if (event.key === 'Escape' && !busyElsewhere(event.target)) setSelected(null);
    };
    window.addEventListener('keydown', press); return () => window.removeEventListener('keydown', press);
  }, []);
  const over = useIncoming(!!library && !adding, value => void collect({ id: crypto.randomUUID(), text: value.url, files: library?.pictures ? value.files.filter(isPicture).slice(0, MAX_IMAGES) : [] }));
  const prefer = (change: Partial<Preference>) => { const next = { ...preference, ...change }; setPreference(next); try { localStorage.setItem(listKey, JSON.stringify(next)); } catch { /* It still holds until the page is closed. */ } };

  const live = useMemo(() => library?.items.filter(item => !item.archived) ?? [], [library]);
  const folders = library?.folders ?? [], folder = folders.find(entry => entry.id === folderId), category = trail(folders, folder?.id ?? null)[0];
  const graph = view === 'graph', unfiled = live.filter(item => !item.folder_id), archived = library?.items.filter(item => item.archived) ?? [], inArchive = view === 'archived';
  // What this address holds, before and after the tags picked above the list.
  const inside = folder && subtree(folders, folder.id), has = (item: Item, name: string) => item.tags.some(own => own.toLowerCase() === name.toLowerCase());
  const here = view === 'unfiled' ? unfiled : inArchive ? archived : inside ? live.filter(item => item.folder_id && inside.has(item.folder_id)) : live;
  const matching = here.filter(item => tagged.every(name => has(item, name)));
  const shown = preference.order === 'newest' ? matching : preference.order === 'oldest' ? matching.toReversed() : matching.toSorted((a, b) => a.title.localeCompare(b.title, language));
  const listView = preference.view ?? 'pictures', known = useMemo(() => byUse(live), [live]), href = (number: number) => `${itemPath(number)}${list && `?${list}`}`;
  const toggle = (number: number) => setSelected(value => { const next = new Set(value); if (!next.delete(number)) next.add(number); return next; });

  /** Something dropped or pasted on the page is stored at once. When that fails, the window opens with everything still in it. */
  async function collect(draft: Draft) {
    const url = draftUrl(draft.text), same = url && library?.items.find(item => item.url && urlKey(item.url) === urlKey(url));
    if (same) { setNotice({ text: t('这个链接已经收过了。') }); router.push(href(same.number), { scroll: false }); return; }
    if (!url && !draft.files.length) return;
    setNotice({ text: t('正在保存…') });
    const left = new Set(draft.files);
    try { file(await store(draft, folder?.id ?? null, sent => left.delete(sent))); } catch (failure) { setNotice(null); setAdding({ draft: { ...draft, files: [...left] }, problem: message(failure) }); }
  }
  /** AI writes the title, the summary and the tags while the owner goes on. */
  async function file(item: FullItem) {
    const mark = (on: boolean) => setWorking(value => { const next = new Set(value); if (on) next.add(item.number); else next.delete(item.number); return next; });
    setAdding(null); mark(true); setNotice({ text: t('已保存，AI 正在整理…') }); void load();
    try { const filed = await organizeItem(item.number), place = trail((await load())?.folders ?? [], filed.folder_id)[0]?.name; setNotice({ text: place ? t('已整理到「{0}」。', place) : t('已整理好，还没有合适的分类。'), undo: async () => { await changeMany([filed], { archived: true }); } }); }
    catch (failure) { await load(); setNotice({ text: `${t('内容已保存。')}${t(message(failure))}` }); }
    finally { mark(false); }
  }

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
      setNotice({ text: [mine.length ? t(done, mine.length) : '', missed ? t('有 {0} 条刚在别处修改过，已跳过。', missed) : ''].filter(Boolean).join(''), undo: mine.length && !change.add_tags ? undo : undefined });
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
    if (item && item.folder_id !== target.id) void tidy([number], { folder_id: target.id }, '已移动 {0} 条。');
  };

  const address = (tags: string[]) => { const next = new URLSearchParams(params); next.delete('tag'); for (const name of tags) next.append('tag', name); return `${home}${next.size ? `?${next}` : ''}`; };
  // Straight into the address: the list is already here, so there is nothing to ask the server for.
  const pick = (name: string) => window.history.replaceState(null, '', address(tagged.some(own => own.toLowerCase() === name.toLowerCase()) ? tagged.filter(own => own.toLowerCase() !== name.toLowerCase()) : [...tagged, name]));
  const menu = <DropdownMenu label={t('显示与整理')} trigger={<SlidersHorizontal size={18} />} className="shrink-0" triggerClassName="w-10 !border-0 !bg-transparent !px-0 hover:!bg-accent md:w-8">{closeMenu => { const run = (work: () => void) => () => { closeMenu(); work(); };
    return <>
      <DropdownMenuItem onClick={run(() => prefer({ view: listView === 'pictures' ? 'rows' : 'pictures' }))}>{listView === 'pictures' ? <List size={16} /> : <LayoutGrid size={16} />}{listView === 'pictures' ? t('列表显示') : t('卡片显示')}</DropdownMenuItem>
      <DropdownMenuItem onClick={run(() => router.push(`${home}?view=graph`))}><Network size={16} />{t('查看关系图')}</DropdownMenuItem>
      {!graph && !query && here.length > 0 && <DropdownMenuItem onClick={run(() => setSelected(selected ? null : new Set()))}><ListChecks size={16} />{selected ? t('退出整理') : t('批量整理')}</DropdownMenuItem>}
      {folder && <DropdownMenuItem onClick={run(() => setFolderForm({ folder, parent: folder.parent_id }))}><Pencil size={16} />{t('编辑分类')}</DropdownMenuItem>}
      {archived.length > 0 && <DropdownMenuItem onClick={run(() => router.push(`${home}?view=archived`))}><Archive size={16} />{t('已归档')}</DropdownMenuItem>}
      <div role="group" aria-label={t('排序')} className="mt-1 border-t pt-1">{(Object.keys(orders) as Order[]).map(order => <DropdownMenuItem key={order} aria-pressed={preference.order === order} onClick={run(() => prefer({ order }))}><span className="w-4">{preference.order === order && <Check size={16} />}</span>{t(orders[order])}</DropdownMenuItem>)}</div></>; }}</DropdownMenu>;
  const tab = (target: string, label: string, active: boolean, drop?: Folder) => <Tab key={target} href={target} label={label} active={active} drop={drop && (event => dropped(drop, event))} />;
  const tabs = <div className="flex items-center gap-2"><nav aria-label={t('分类')} className="-m-1 flex min-w-0 flex-1 items-center gap-1 overflow-x-auto p-1 [scrollbar-width:none]">
    {tab(home, t('全部'), !folder && !view && !query)}
    {childFolders(folders, null).map(entry => tab(folderHref(entry.id), entry.name, category?.id === entry.id, entry))}
    {unfiled.length > 0 && tab(`${home}?view=unfiled`, `${t('待整理')} ${unfiled.length}`, view === 'unfiled')}
    {inArchive && tab(`${home}?view=archived`, t('已归档'), true)}
    <Button type="button" variant="ghost" size="icon" className="shrink-0 text-muted-foreground" aria-label={t('新建分类')} title={t('新建分类')} onClick={() => setFolderForm({ parent: null })}><Plus size={16} /></Button></nav>{menu}</div>;
  // Tags that still lead somewhere, the most used first. Picking one leaves the others where they are.
  const tags = byUse(here).filter(name => tagged.some(own => own.toLowerCase() === name.toLowerCase()) || matching.some(item => has(item, name)));

  // Over everything, a tag is worth showing at once when it leads across categories.
  const wide = folderId || view ? [] : tags.filter(name => new Set(here.filter(item => has(item, name)).map(item => trail(folders, item.folder_id)[0]?.id)).size > 1);
  const first = (wide.length ? wide : tags).slice(0, TOP_TAGS);

  function page() {
    if (graph) return <Graph key={params.get('at') ?? ''} folders={folders} items={live} links={library!.links} at={params.get('at') ?? ''} />;
    if (query) return <Results key={query} query={query} items={live} folders={folders} />;
    if (folderId && !folder) return <p className="text-sm text-muted-foreground">{t('找不到这个分类。')}</p>;
    return <>{folder?.parent_id && <div className="mb-3"><Crumbs folders={trail(folders, folder.id)} /></div>}
      {tags.length > 0 && <TagRow key={`${folderId}${view}`} tags={tags} first={first} on={tagged} pick={pick} />}
      {shown.length ? <Items items={shown.slice(0, limit)} folders={folders} place /> : <Empty />}
      {shown.length > limit && <div className="mt-4 text-center"><Button type="button" variant="outline" onClick={() => setLimit(value => value + PAGE)}>{t('再显示 {0} 条', Math.min(PAGE, shown.length - limit))}</Button></div>}</>;
  }
  // "All" means what can be seen, never items further down.
  const visible = shown.slice(0, limit), all = () => setSelected(value => new Set(value?.size === visible.length ? [] : visible.map(item => item.number)));
  return <ListContext.Provider value={{ view: listView, selected, toggle, href, working, failed: text => setNotice({ text: t(text) }) }}><div ref={root}>
    <h1 className="sr-only">{t('收集')}</h1>
    <PageActions>
      <button type="button" disabled={!library} aria-label={t('搜索收集')} aria-keyshortcuts="Meta+K Control+K /" className={`flex h-10 w-10 shrink-0 items-center justify-center gap-2 rounded-md text-sm text-muted-foreground hover:bg-accent disabled:opacity-50 sm:w-60 sm:justify-start sm:border sm:border-input sm:px-2.5 md:h-8 ${focus}`} onClick={() => setSearching(true)}><Search size={16} aria-hidden="true" /><span className="hidden min-w-0 flex-1 truncate text-left sm:block">{query || t('搜索')}</span><kbd className="hidden font-sans text-[13px] sm:block">⌘K</kbd></button>
      <Button type="button" size="icon" className="shrink-0" aria-label={t('添加收藏')} title={t('添加收藏')} disabled={!library} onClick={() => setAdding({ draft: { id: crypto.randomUUID(), text: '', files: [] } })}><Plus size={16} /></Button>
    </PageActions>
    {error && <div role="alert" className="flex items-center gap-3 border-b px-4 py-3 text-sm sm:px-6"><span>{t(error)}</span><Button type="button" variant="outline" size="sm" onClick={() => void load()}>{t('重试')}</Button></div>}
    {library && <div className="px-4 py-4 sm:px-6">{tabs}<div className="mt-3">{page()}</div>
      {selected && !graph && !query && <SelectionBar count={selected.size} total={visible.length} folders={folders} tags={known} archived={inArchive} busy={busy} all={all} close={() => setSelected(null)}
        move={target => void tidy([...selected], { folder_id: target }, '已移动 {0} 条。')} tag={added => void tidy([...selected], { add_tags: added }, '已为 {0} 条添加标签。')} archive={() => void tidy([...selected], { archived: !inArchive }, inArchive ? '已恢复 {0} 条。' : '已归档 {0} 条。')} />}</div>}
    {library && code && <ItemDrawer code={code} library={library} beside={graph || query ? [] : shown} known={known} back={`${home}${list && `?${list}`}`} changed={async () => { await load(); }} />}
    {notice && <div role="status" className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex w-max max-w-[calc(100vw_-_2rem)] -translate-x-1/2 items-center gap-3 rounded-md bg-primary py-1.5 pl-4 pr-1.5 text-sm text-primary-foreground"><span className="py-2">{notice.text}</span>{notice.undo && <button type="button" disabled={busy} className="h-9 rounded-md px-3 font-semibold underline underline-offset-4 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" onClick={() => void undo()}>{t('撤销')}</button>}
      <button type="button" aria-label={t('关闭')} title={t('关闭')} className="grid h-9 w-9 place-items-center rounded-md hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" onClick={() => setNotice(null)}><X size={16} /></button></div>}
    {over && <div className="pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-lg border-2 border-dashed border-primary bg-background/90 text-lg font-semibold">{t('松开即可添加')}</div>}
    {searching && library && <QuickSearch library={library} close={() => setSearching(false)} />}
    {adding && library && <QuickAdd start={adding.draft} problem={adding.problem} folderId={folder?.id ?? null} pictures={library.pictures} close={() => setAdding(null)} saved={item => void file(item)} />}
    {folderForm && <FolderForm {...folderForm} folders={folders} close={() => setFolderForm(null)} saved={next => { setFolderForm(null); void load(); router.push(next ? folderHref(next) : home); }} />}
  </div></ListContext.Provider>;
}

/** Tags in use, the most used first. */
function byUse(items: Item[]) {
  const counts = new Map<string, number>();
  for (const item of items) for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([tag]) => tag);
}
/** One category. Items can be dropped on it. */
function Tab({ href, label, active, drop }: { href: string; label: string; active: boolean; drop?: (event: DragEvent) => void }) {
  const [over, setOver] = useState(false), holds = (event: DragEvent) => !!drop && event.dataTransfer.types.includes(dragType);
  return <Link href={href} draggable={false} aria-current={active ? 'page' : undefined} className={`flex h-10 shrink-0 items-center rounded-full px-3.5 text-sm md:h-8 md:px-3 ${focus} ${active ? 'bg-primary font-medium text-primary-foreground' : 'hover:bg-accent'} ${over ? 'ring-2 ring-ring' : ''}`}
    onDragOver={event => { if (holds(event)) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={event => { setOver(false); if (holds(event)) { event.preventDefault(); drop!(event); } }}>{label}</Link>;
}
const TOP_TAGS = 10;
/** Tags on one line, only the `first` ones and those picked. The button at the end shows the rest. */
function TagRow({ tags, first, on, pick }: { tags: string[]; first: string[]; on: string[]; pick: (tag: string) => void }) {
  const { t } = useLanguage(), row = useRef<HTMLDivElement>(null), [open, setOpen] = useState(false), [more, setMore] = useState(false);
  useEffect(() => {
    const element = row.current;
    if (!element || open) return;
    const watch = new ResizeObserver(() => setMore(element.scrollWidth > element.clientWidth + 1));
    watch.observe(element); return () => watch.disconnect();
  }, [open, tags.length]);
  const chosen = (tag: string) => on.some(own => own.toLowerCase() === tag.toLowerCase()), shown = open ? tags : tags.filter(tag => first.includes(tag) || chosen(tag));
  const label = open ? t('收起标签') : t('展开全部标签');
  return <div className="mb-4 flex items-start gap-2"><div ref={row} role="group" aria-label={t('按标签筛选')} className={`-m-1 flex min-w-0 flex-1 gap-0.5 p-1 ${open ? 'flex-wrap' : 'overflow-x-auto [scrollbar-width:none]'}`}>
    {shown.map(tag => { const active = chosen(tag); return <button key={tag} type="button" aria-pressed={active} className={`h-9 shrink-0 rounded-md px-2 text-[13px] md:h-7 ${focus} ${active ? 'bg-accent font-medium' : 'text-muted-foreground hover:text-foreground'}`} onClick={() => pick(tag)}>#{tag}</button>; })}</div>
    {(open || more || shown.length < tags.length) && <Button type="button" variant="ghost" size="icon" className="shrink-0 text-muted-foreground md:!h-7" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(value => !value)}><ChevronDown size={16} className={open ? 'rotate-180' : ''} /></Button>}</div>;
}

function Empty() {
  const { t } = useLanguage();
  return <p className="text-sm text-muted-foreground">{t('还没有内容。把链接、图片或文字贴到这里，AI 会整理好。')}</p>;
}
function Results({ query, items, folders }: { query: string; items: Item[]; folders: Folder[] }) {
  const { t } = useLanguage(), [result, setResult] = useState<{ hits: Hit[]; meaning: boolean } | null>(null), [error, setError] = useState('');
  useEffect(() => { let current = true; search(query).then(found => { if (current) setResult(found); }, failure => { if (current) setError(message(failure)); }); return () => { current = false; }; }, [query]);
  const found = result?.hits.flatMap(hit => items.find(item => item.number === hit.number) ?? []) ?? [];
  return <><h2 className="mb-4 text-lg font-semibold">{t('「{0}」的搜索结果', query)}</h2><div aria-live="polite">
    {error ? <p role="alert" className="text-sm">{t(error)}</p> : !result ? <p className="text-sm text-muted-foreground">{t('正在搜索…')}</p> : <>
      {!result.meaning && <p className="mb-3 text-sm text-muted-foreground">{t('语义搜索暂时不可用，以下是按文字匹配的结果。')}</p>}
      {found.length ? <Items items={found} folders={folders} place /> : <p className="text-sm text-muted-foreground">{t('没有找到，换个说法试试。')}</p>}</>}</div></>;
}
