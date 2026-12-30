'use client';
import { useState } from 'react';
import { Archive, ArchiveRestore, Check, Tag, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Dialog } from '../../../components/ui/dialog';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import type { Folder } from '../domain';
import FolderSelect from './FolderSelect';
import TagInput from './TagInput';

/** What can be done with the selected items. It stays at the bottom while the list scrolls. */
export default function SelectionBar({ count, total, folders, tags, archived, busy, all, move, tag, archive, close }: { count: number; total: number; folders: Folder[]; tags: string[]; archived: boolean; busy: boolean; all: () => void; move: (folder: string) => void; tag: (tags: string[]) => void; archive: () => void; close: () => void }) {
  const { t } = useLanguage(), [tagging, setTagging] = useState(false), [chosen, setChosen] = useState<string[]>([]), off = busy || !count, label = archived ? t('恢复') : t('归档');
  const save = () => { if (chosen.length) { setTagging(false); setChosen([]); tag(chosen); } };
  return <div role="toolbar" aria-label={t('整理所选内容')} className="sticky bottom-0 z-10 mt-6 flex flex-wrap items-center gap-2 border-t bg-background py-3">
    <span role="status" className="text-sm font-medium">{t('已选 {0} 条', count)}</span>
    <Button type="button" variant="ghost" size="sm" onClick={all}>{count === total ? t('取消全选') : t('全选')}</Button>
    <div className="order-last w-full sm:order-none sm:ml-auto sm:w-52"><fieldset disabled={off} className="disabled:opacity-50"><FolderSelect folders={folders} value="" none={t('移到分类…')} label={t('移到分类')} onChange={event => { if (event.target.value) move(event.target.value); }} /></fieldset></div>
    <Button type="button" variant="outline" size="icon" className="ml-auto sm:ml-0" aria-label={t('加标签')} title={t('加标签')} disabled={off} onClick={() => setTagging(true)}><Tag size={18} /></Button>
    <Button type="button" variant="outline" size="icon" aria-label={label} title={label} disabled={off} onClick={archive}>{archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}</Button>
    <Button type="button" variant="ghost" size="icon" aria-label={t('退出整理')} title={t('退出整理')} onClick={close}><X size={18} /></Button>
    {tagging && <Dialog size="sm" title={t('加标签')} closeLabel={t('关闭')} onClose={() => setTagging(false)}><form className="space-y-4" onSubmit={event => { event.preventDefault(); save(); }}>
      <TagInput autoFocus value={chosen} known={tags} onChange={setChosen} />
      <div className="flex justify-end"><Button type="submit" size="icon" aria-label={t('保存')} title={t('保存')} disabled={!chosen.length}><Check size={18} /></Button></div></form></Dialog>}
  </div>;
}
