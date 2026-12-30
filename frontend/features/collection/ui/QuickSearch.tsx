'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Folder as FolderIcon, Search, Tag, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { itemPath, pathName, rankByWords, type Item } from '../domain';
import { openedItems, search, type Library } from './client';
import { folderHref, home, Picture, tagHref } from './lists';

type Option = { key: string; href: string; label: string; detail: string; icon: React.ReactNode };
const LIMIT = 8, PAUSE = 350;

/** Results while typing: names, tags and folders at once from what is loaded, then the search by meaning. Empty: the items opened last. */
export default function QuickSearch({ library, close }: { library: Library; close: () => void }) {
  const { t } = useLanguage(), router = useRouter(), dialog = useRef<HTMLDialogElement>(null), list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState(''), [found, setFound] = useState<{ query: string; numbers: number[] } | null>(null), [active, setActive] = useState('');
  const wanted = query.trim(), live = useMemo(() => library.items.filter(item => !item.archived), [library]);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    // When this fails, the names and tags below still work.
    const timer = setTimeout(() => search(wanted).then(({ hits }) => { if (current) setFound({ query: wanted, numbers: hits.map(hit => hit.number) }); }, () => { if (current) setFound({ query: wanted, numbers: [] }); }), PAUSE);
    return () => { current = false; clearTimeout(timer); };
  }, [wanted]);
  const options = useMemo<Option[]>(() => {
    const byNumber = new Map(live.map(item => [item.number, item]));
    const show = (item: Item): Option => ({ key: `item-${item.number}`, href: itemPath(item.number), label: item.title, detail: pathName(library.folders, item.folder_id) || t('待整理'), icon: <Picture item={item} className="h-10 w-10 shrink-0" /> });
    const pick = (numbers: number[]) => [...new Set(numbers)].flatMap(number => byNumber.get(number) ?? []).slice(0, LIMIT).map(show);
    if (!wanted) return pick(openedItems());
    const lower = wanted.toLowerCase(), box = 'grid h-10 w-10 shrink-0 place-items-center text-muted-foreground';
    const folders = library.folders.filter(folder => folder.name.toLowerCase().includes(lower)).slice(0, 3).map(folder => ({ key: `folder-${folder.id}`, href: folderHref(folder.id), label: folder.name, detail: pathName(library.folders, folder.parent_id) || t('文件夹'), icon: <span className={box}><FolderIcon size={18} /></span> }));
    const tags = [...new Set(live.flatMap(item => item.tags))].filter(tag => tag.toLowerCase().includes(lower)).slice(0, 3).map(tag => ({ key: `tag-${tag}`, href: tagHref(tag), label: tag, detail: t('标签'), icon: <span className={box}><Tag size={18} /></span> }));
    const near = rankByWords(live.map(item => ({ number: item.number, folder_id: item.folder_id, title: item.title, summary: item.summary, url: item.url, tags: item.tags.join(' '), path: pathName(library.folders, item.folder_id), picture: '', liked: '', origin: '' })), wanted).map(row => row.number);
    return [...pick([...(found?.query === wanted ? found.numbers : []), ...near]), ...folders, ...tags, { key: 'all', href: `${home}?q=${encodeURIComponent(wanted)}`, label: t('看「{0}」的全部结果', wanted), detail: '', icon: <span className={box}><Search size={18} /></span> }];
  }, [wanted, found, live, library, t]);
  // The choice stays on the same entry when better results arrive around it.
  const index = Math.max(0, options.findIndex(option => option.key === active)), chosen = options[index];
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [chosen?.key]);
  const go = (option?: Option) => { if (option) { close(); router.push(option.href); } };
  function press(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setActive(options[(index + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length]?.key ?? ''); }
    if (event.key === 'Enter') { event.preventDefault(); go(chosen); }
  }
  return <dialog ref={dialog} aria-label={t('搜索收集')} onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }} style={{ height: 'fit-content' }}
    className="console-root mx-auto mb-auto mt-[max(1rem,8svh)] max-h-[80dvh] w-[calc(100%_-_2rem)] max-w-xl rounded-lg border bg-background p-0 text-foreground backdrop:bg-black/40">
    <div className="flex items-center gap-2 border-b pl-4 pr-2"><Search size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
      <input autoFocus type="text" role="combobox" aria-expanded={options.length > 0} aria-controls="collection-options" aria-activedescendant={chosen && `collection-${chosen.key}`} aria-label={t('搜索收集')} placeholder={t('想找什么？模糊一点也行')} maxLength={500} value={query} className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground" onChange={event => { setQuery(event.target.value); setActive(''); }} onKeyDown={press} />
      <Button type="button" variant="ghost" size="icon" aria-label={t('关闭')} title={t('关闭')} onClick={close}><X size={18} /></Button></div>
    {!wanted && options.length > 0 && <p className="px-4 pt-3 text-sm text-muted-foreground">{t('最近打开的')}</p>}
    <ul ref={list} id="collection-options" role="listbox" aria-label={t('搜索结果')} className="max-h-[60dvh] overflow-y-auto p-2">{options.map(option => <li key={option.key} id={`collection-${option.key}`} role="option" aria-selected={option === chosen} className={`flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 ${option === chosen ? 'bg-accent' : ''}`} onPointerMove={() => setActive(option.key)} onClick={() => go(option)}>
      {option.icon}<span className="min-w-0 flex-1 truncate text-sm font-medium">{option.label}</span><span className="max-w-[45%] shrink-0 truncate text-sm text-muted-foreground">{option.detail}</span></li>)}</ul>
  </dialog>;
}
