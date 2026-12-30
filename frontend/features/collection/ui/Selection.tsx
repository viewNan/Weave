'use client';
import { useState } from 'react';
import { Archive, ArchiveRestore, Check, Tag, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Dialog } from '../../../components/ui/dialog';
import { Input } from '../../../components/ui/input';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import type { Folder } from '../domain';
import FolderSelect from './FolderSelect';
import { focus } from './lists';

export const splitTags = (value: string) => value.split(/[、,，\n]/u).map(tag => tag.trim()).filter(Boolean);

/** What can be done with the selected items. It stays at the bottom while the list scrolls. */
export default function SelectionBar({ count, total, folders, tags, archived, busy, all, move, tag, archive, close }: { count: number; total: number; folders: Folder[]; tags: string[]; archived: boolean; busy: boolean; all: () => void; move: (folder: string) => void; tag: (tags: string[]) => void; archive: () => void; close: () => void }) {
  const { t } = useLanguage(), [tagging, setTagging] = useState(false), [value, setValue] = useState(''), off = busy || !count, label = archived ? t('恢复') : t('归档');
  const chosen = splitTags(value), save = () => { if (chosen.length) { setTagging(false); setValue(''); tag(chosen); } };
  return <div role="toolbar" aria-label={t('整理选中的')} className="sticky bottom-0 z-10 mt-6 flex flex-wrap items-center gap-2 border-t bg-background py-3">
    <span role="status" className="text-sm font-medium">{t('选了 {0} 条', count)}</span>
    <Button type="button" variant="ghost" size="sm" onClick={all}>{count === total ? t('全不选') : t('全选')}</Button>
    <div className="order-last w-full sm:order-none sm:ml-auto sm:w-52"><fieldset disabled={off} className="disabled:opacity-50"><FolderSelect folders={folders} value="" none={t('移到文件夹…')} label={t('移到文件夹')} onChange={event => { if (event.target.value) move(event.target.value); }} /></fieldset></div>
    <Button type="button" variant="outline" size="icon" className="ml-auto sm:ml-0" aria-label={t('加标签')} title={t('加标签')} disabled={off} onClick={() => setTagging(true)}><Tag size={18} /></Button>
    <Button type="button" variant="outline" size="icon" aria-label={label} title={label} disabled={off} onClick={archive}>{archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}</Button>
    <Button type="button" variant="ghost" size="icon" aria-label={t('不选了')} title={t('不选了')} onClick={close}><X size={18} /></Button>
    {tagging && <Dialog size="sm" title={t('加标签')} closeLabel={t('关闭')} onClose={() => setTagging(false)}><form className="space-y-4" onSubmit={event => { event.preventDefault(); save(); }}>
      <Input autoFocus aria-label={t('标签')} placeholder={t('用「、」隔开')} value={value} onChange={event => setValue(event.target.value)} />
      <div className="flex flex-wrap gap-2">{tags.filter(tag => !chosen.includes(tag)).slice(0, 16).map(tag => <button key={tag} type="button" className={`h-9 rounded-md border px-3 text-sm hover:bg-accent ${focus}`} onClick={() => setValue([...chosen, tag].join('、'))}>{tag}</button>)}</div>
      <div className="flex justify-end"><Button type="submit" size="icon" aria-label={t('保存')} title={t('保存')} disabled={!chosen.length}><Check size={18} /></Button></div></form></Dialog>}
  </div>;
}
