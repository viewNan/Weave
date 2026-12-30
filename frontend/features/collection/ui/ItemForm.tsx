'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, ImagePlus, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Dialog } from '../../../components/ui/dialog';
import { Input } from '../../../components/ui/input';
import { Textarea } from '../../../components/ui/textarea';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { isWebUrl } from '../../practice/domain';
import { itemPath, MAX_IMAGES, type FullItem } from '../domain';
import { addImage, addItem, getItem, message, readLink, removeImage, smallImageUrl, updateItem, type Library } from './client';
import FolderSelect from './FolderSelect';
import { splitTags } from './Selection';
import type { Incoming } from './useIncoming';

const texts = ['url', 'title', 'summary', 'liked', 'body', 'picture'] as const;
type Values = Record<typeof texts[number] | 'tags' | 'folder_id', string>;
const isPicture = (file: File) => file.type.startsWith('image/');
function LocalPicture({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  useEffect(() => { const made = URL.createObjectURL(file); setUrl(made); return () => URL.revokeObjectURL(made); }, [file]);
  return url ? <img src={url} alt={file.name} className="aspect-[4/3] w-full rounded-md border object-cover" /> : <span className="block aspect-[4/3] w-full rounded-md border" />;
}

/** Adds an item, perhaps from something pasted or dropped (`start`), or changes `item`. `partly` runs when something was stored but not everything, so the page behind stays right. */
export default function ItemForm({ library, item, start, folderId, close, partly, saved }: { library: Library; item?: FullItem; start?: Incoming; folderId: string | null; close: () => void; partly: () => Promise<void>; saved: (item: FullItem) => void }) {
  const { t } = useLanguage(), [id] = useState(() => crypto.randomUUID());
  const [first] = useState<Values>(() => ({ url: item?.url ?? start?.url ?? '', title: item?.title ?? '', summary: item?.summary ?? '', liked: item?.liked ?? '', body: item?.body ?? '', picture: item?.picture ?? '', tags: item?.tags.join('、') ?? '', folder_id: folderId ?? '' }));
  const [values, setValues] = useState(first), [files, setFiles] = useState<File[]>(() => library.pictures ? start?.files.filter(isPicture).slice(0, MAX_IMAGES) ?? [] : []), [images, setImages] = useState(item?.images ?? []);
  // What the server holds. Set after a new item is stored, so trying again after a failed picture changes it instead of adding another.
  const stored = useRef(item), [busy, setBusy] = useState(false), [error, setError] = useState(''), picker = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState<{ state: 'reading' | 'failed' | 'known'; number?: number } | null>(null), asked = useRef(item?.url ?? '');
  const dirty = files.length > 0 || JSON.stringify(values) !== JSON.stringify(first);
  const leave = () => { if (!busy && (!dirty || window.confirm(t('还没保存，要关掉吗？')))) close(); };
  const set = (key: keyof Values) => (event: { target: { value: string } }) => setValues(value => ({ ...value, [key]: event.target.value }));
  /** Reads the page behind a new link and fills in only what is still empty. */
  async function lookUp(value: string) {
    const url = value.trim();
    if (url === asked.current) return;
    asked.current = url; setLink(null);
    if (!isWebUrl(url) || url === stored.current?.url) return;
    setLink({ state: 'reading' });
    const result = await readLink(url).catch(() => null);
    if (asked.current !== url) return;
    if (result?.known) { setLink(result.known === item?.number ? null : { state: 'known', number: result.known }); return; }
    const page = result?.page;
    if (!page) { setLink({ state: 'failed' }); return; }
    setLink(null); setValues(current => ({ ...current, title: current.title || page.title, summary: current.summary || page.summary }));
    if (page.image && library.pictures && !images.length) { const { type, data } = page.image, file = new File([Uint8Array.from(atob(data), character => character.charCodeAt(0))], 'cover', { type }); setFiles(current => current.length ? current : [file]); }
  }
  useEffect(() => { if (start?.url) void lookUp(start.url); /* Once, for what the form was opened with. */ }, []);
  function pick(list: Iterable<File>) {
    const pictures = [...list].filter(isPicture), room = MAX_IMAGES - images.length - files.length;
    if (pictures.length > room) setError('一条最多放 10 张图。');
    setFiles(value => [...value, ...pictures.slice(0, Math.max(0, room))]);
  }
  async function removeStored(image: string) {
    if (busy || !window.confirm(t('删掉这张图吗？删了不能恢复。'))) return;
    setBusy(true); setError('');
    try { await removeImage(image); setImages(value => value.filter(entry => entry.id !== image)); await partly(); } catch (failure) { setError(message(failure)); } finally { setBusy(false); }
  }
  async function save() {
    if (busy) return;
    setBusy(true); setError('');
    const fields = { ...Object.fromEntries(texts.map(key => [key, values[key]])), tags: splitTags(values.tags), folder_id: values.folder_id || null };
    try {
      stored.current = stored.current ? await updateItem(stored.current, fields) : await addItem({ id, ...fields });
      for (const entry of files) { const image = await addImage(stored.current.number, entry); setImages(value => [...value, image]); setFiles(value => value.filter(other => other !== entry)); }
      saved(await getItem(String(stored.current.number)));
    } catch (failure) { setError(message(failure)); if (stored.current !== item) await partly(); } finally { setBusy(false); }
  }
  const label = 'block space-y-1.5 text-sm font-medium', remove = 'absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-md border bg-background hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  return <Dialog title={item ? t('编辑') : t('收一条')} closeLabel={t('关闭')} onClose={leave}>
    <form className="space-y-4" onSubmit={event => { event.preventDefault(); void save(); }} onPaste={event => { if (library.pictures && event.clipboardData.files.length) { event.preventDefault(); pick(event.clipboardData.files); } }}>
      {(images.length > 0 || files.length > 0) && <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {images.map(image => <li key={image.id} className="relative"><img src={smallImageUrl(image.id)} alt="" className="aspect-[4/3] w-full rounded-md border object-cover" /><button type="button" className={remove} aria-label={t('删掉这张图')} title={t('删掉这张图')} disabled={busy} onClick={() => void removeStored(image.id)}><X size={16} /></button></li>)}
        {files.map((entry, index) => <li key={`${index}-${entry.name}-${entry.lastModified}`} className="relative"><LocalPicture file={entry} /><button type="button" className={remove} aria-label={t('不要这张图')} title={t('不要这张图')} disabled={busy} onClick={() => setFiles(value => value.filter(other => other !== entry))}><X size={16} /></button></li>)}</ul>}
      {library.pictures ? <><input ref={picker} type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" multiple hidden onChange={event => { pick(event.target.files ?? []); event.target.value = ''; }} />
        <button type="button" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-slate-400 p-4 text-sm text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => picker.current?.click()} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); pick(event.dataTransfer.files); }}><ImagePlus size={18} aria-hidden="true" />{t('选图片，或粘贴截图')}</button></>
        : <p className="text-sm text-muted-foreground">{t('图片存储还没开通。')}</p>}
      <label className={label}><span>{t('链接')}</span><Input type="url" maxLength={2000} value={values.url} onChange={set('url')} onBlur={event => void lookUp(event.target.value)} onPaste={event => { const input = event.currentTarget; setTimeout(() => void lookUp(input.value)); }} /></label>
      <p role="status" className="!mt-2 text-sm text-muted-foreground empty:hidden">{link?.state === 'reading' ? t('正在读这个网页…') : link?.state === 'failed' ? t('这个网页读不到，请自己填。') : link?.number ? <>{t('这个链接已经收过了。')} <Link href={itemPath(link.number)} className="text-foreground underline underline-offset-4" onClick={close}>{t('打开那一条')}</Link></> : ''}</p>
      <label className={label}><span>{t('标题')}</span><Input required maxLength={200} value={values.title} onChange={set('title')} /></label>
      <label className={label}><span>{t('文件夹')}</span><FolderSelect folders={library.folders} value={values.folder_id} none={t('待整理')} onChange={set('folder_id')} /></label>
      <label className={label}><span>{t('标签')}</span><Input value={values.tags} placeholder={t('用「、」隔开')} onChange={set('tags')} /></label>
      <label className={label}><span>{t('喜欢哪里')}</span><Textarea className="min-h-16" maxLength={2000} value={values.liked} onChange={set('liked')} /></label>
      <details><summary className="cursor-pointer rounded-sm text-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t('简介、全文和画面描述')}</summary><div className="mt-4 space-y-4">
        <label className={label}><span>{t('简介')}</span><Textarea maxLength={2000} value={values.summary} onChange={set('summary')} /></label>
        <label className={label}><span>{t('全文')}</span><Textarea className="min-h-40" maxLength={100_000} value={values.body} onChange={set('body')} /></label>
        <label className={label}><span>{t('画面描述，搜索时会用到')}</span><Textarea maxLength={2000} value={values.picture} onChange={set('picture')} /></label></div></details>
      {error && <p role="alert" className="text-sm text-red-700">{t(error)}</p>}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" size="icon" aria-label={t('取消')} title={t('取消')} disabled={busy} onClick={leave}><X size={18} /></Button><Button type="submit" size="icon" aria-label={t('保存')} title={t('保存')} disabled={busy}><Check size={18} /></Button></div>
    </form>
  </Dialog>;
}
