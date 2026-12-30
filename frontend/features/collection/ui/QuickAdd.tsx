'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Dialog } from '../../../components/ui/dialog';
import { Textarea } from '../../../components/ui/textarea';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { isWebUrl } from '../../practice/domain';
import { MAX_IMAGES, roughTitle, type FullItem } from '../domain';
import { addImage, addItem, message } from './client';

/** Something on its way into the collection. The id stays the same when saving is tried again, so nothing is stored twice. */
export type Draft = { id: string; text: string; files: File[] };
export const draftUrl = (text: string) => { const value = text.trim(); return !/\s/u.test(value) && isWebUrl(value) ? value : ''; };
/** Stores the draft as it is; AI does the rest later. `sent` runs for each picture that is safe. */
export async function store(draft: Draft, folderId: string | null, sent: (file: File) => void): Promise<FullItem> {
  const url = draftUrl(draft.text), body = url ? '' : draft.text.trim();
  const item = await addItem({ id: draft.id, url, body, title: roughTitle(url, body), folder_id: folderId });
  for (const file of draft.files) { await addImage(item.number, file); sent(file); }
  return item;
}
export const isPicture = (file: File) => file.type.startsWith('image/');
export function LocalPicture({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  useEffect(() => { const made = URL.createObjectURL(file); setUrl(made); return () => URL.revokeObjectURL(made); }, [file]);
  return url ? <img src={url} alt={file.name} className="aspect-[4/3] w-full rounded-md border object-cover" /> : <span className="block aspect-[4/3] w-full rounded-md border" />;
}

/** One field for a link, a text or pictures. `problem`: why saving `start` straight from the page failed. */
export default function QuickAdd({ start, problem, folderId, pictures, close, saved }: { start: Draft; problem?: string; folderId: string | null; pictures: boolean; close: () => void; saved: (item: FullItem) => void }) {
  const { t } = useLanguage(), [text, setText] = useState(start.text), [files, setFiles] = useState(start.files), [busy, setBusy] = useState(false), [error, setError] = useState(problem ?? ''), picker = useRef<HTMLInputElement>(null);
  const empty = !text.trim() && !files.length, leave = () => { if (!busy && (empty || window.confirm(t('内容尚未保存，确定关闭吗？')))) close(); };
  function pick(list: Iterable<File>) {
    const chosen = [...list].filter(isPicture), room = MAX_IMAGES - files.length;
    if (chosen.length > room) setError('每条最多 10 张图片。');
    setFiles(value => [...value, ...chosen.slice(0, room)]);
  }
  async function save() {
    if (busy || empty) return;
    setBusy(true); setError('');
    try { saved(await store({ id: start.id, text, files }, folderId, file => setFiles(value => value.filter(other => other !== file)))); } catch (failure) { setError(message(failure)); setBusy(false); }
  }
  return <Dialog size="sm" title={t('添加收藏')} closeLabel={t('关闭')} onClose={leave}>
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); void save(); }} onDragOver={event => event.preventDefault()} onDrop={event => { if (pictures && event.dataTransfer.files.length) { event.preventDefault(); pick(event.dataTransfer.files); } }} onPaste={event => { if (pictures && event.clipboardData.files.length) { event.preventDefault(); pick(event.clipboardData.files); } }}>
      <Textarea autoFocus className="min-h-32" maxLength={100_000} aria-label={t('链接、文字或图片')} placeholder={t('粘贴链接、文字或图片，标题、摘要和标签由 AI 来写')} value={text} disabled={busy} onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void save(); } }} />
      {files.length > 0 && <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">{files.map((file, index) => <li key={`${index}-${file.name}-${file.lastModified}`} className="relative"><LocalPicture file={file} /><button type="button" className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-md border bg-background hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={t('移除图片')} title={t('移除图片')} disabled={busy} onClick={() => setFiles(value => value.filter(other => other !== file))}><X size={16} /></button></li>)}</ul>}
      {error && <p role="alert" className="text-sm text-red-700">{t(error)}</p>}
      <div className="flex items-center justify-between">{pictures ? <><input ref={picker} type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" multiple hidden onChange={event => { pick(event.target.files ?? []); event.target.value = ''; }} />
        <Button type="button" variant="ghost" size="icon" aria-label={t('选图片')} title={t('选图片')} disabled={busy} onClick={() => picker.current?.click()}><ImagePlus size={18} /></Button></> : <span className="text-sm text-muted-foreground">{t('图片存储尚未开通。')}</span>}
        <Button type="submit" size="icon" aria-label={t('保存')} title={t('保存')} disabled={busy || empty}><Check size={18} /></Button></div>
    </form>
  </Dialog>;
}
