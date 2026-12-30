'use client';
import { useState } from 'react';
import { Archive, Check } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Dialog } from '../../../components/ui/dialog';
import { Input } from '../../../components/ui/input';
import { Textarea } from '../../../components/ui/textarea';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { subtree, type Folder } from '../domain';
import { archiveFolder, message, saveFolder } from './client';
import FolderSelect from './FolderSelect';

/** `saved` gets the folder to show next, or null for the front page. */
export default function FolderForm({ folder, parent, folders, close, saved }: { folder?: Folder; parent: string | null; folders: Folder[]; close: () => void; saved: (id: string | null) => void }) {
  const { t } = useLanguage(), [id] = useState(() => folder?.id ?? crypto.randomUUID()), [name, setName] = useState(folder?.name ?? ''), [note, setNote] = useState(folder?.note ?? ''), [place, setPlace] = useState(parent ?? '');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function run(work: () => Promise<string | null>) {
    if (busy) return;
    setBusy(true); setError('');
    try { saved(await work()); } catch (failure) { setError(message(failure)); setBusy(false); }
  }
  const label = 'block space-y-1.5 text-sm font-medium';
  return <Dialog size="sm" title={folder ? t('编辑分类') : t('新建分类')} closeLabel={t('关闭')} onClose={() => { if (!busy) close(); }}>
    <form className="space-y-4" onSubmit={event => { event.preventDefault(); void run(async () => (await saveFolder({ id, name, note, parent_id: place || null, revision: folder?.revision })).id); }}>
      <label className={label}><span>{t('名称')}</span><Input required maxLength={60} value={name} onChange={event => setName(event.target.value)} /></label>
      {folder && <label className={label}><span>{t('上级分类')}</span><FolderSelect folders={folders} value={place} none={t('无（顶层）')} without={folder && subtree(folders, folder.id)} onChange={event => setPlace(event.target.value)} /></label>}
      <label className={label}><span>{t('收录说明')}</span><Textarea className="min-h-16" maxLength={300} value={note} placeholder={t('写明放什么、不放什么，AI 会照此分类')} onChange={event => setNote(event.target.value)} /></label>
      {error && <p role="alert" className="text-sm text-red-700">{t(error)}</p>}
      <div className="flex justify-end gap-2">{folder && <Button type="button" variant="outline" size="icon" aria-label={t('归档分类')} title={t('归档分类')} disabled={busy} onClick={() => void run(async () => { await archiveFolder(folder); return folder.parent_id; })}><Archive size={18} /></Button>}
        <Button type="submit" size="icon" aria-label={t('保存')} title={t('保存')} disabled={busy}><Check size={18} /></Button></div>
    </form>
  </Dialog>;
}
