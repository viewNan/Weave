'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Textarea } from '../../../components/ui/textarea';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { displayCode, questionCode, type Dashboard, type PracticeItem } from '../domain';
import { fieldLimits, validateField, type ItemChanges, type ItemField } from '../item-edit';

export const questionTypes = ['经历行动型', '判断选择型', '质询压力型', '观点假设型'];
export type SaveItem = (item: PracticeItem, changes: ItemChanges) => Promise<unknown>;
type Draft = { item: PracticeItem; field: ItemField; value: string; error?: string };
const labels = { group_id: '大分类', prompt: '题目', code: '题目编号', outline: '关键词提示', script: '参考稿', reference_url: '参考链接', question_type: '题目分类' };

export function useFieldEditor(onSave: SaveItem) {
  const drafts = useRef(new Map<ItemField, Draft>()), latest = useRef<PracticeItem | null>(null), queue = useRef(Promise.resolve(true));
  const [, render] = useState(0), [active, setActive] = useState<ItemField | null>(null), [saved, setSaved] = useState(false);
  const flash = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(flash.current), []);
  const update = () => render(value => value + 1);
  function save(field: ItemField) {
    const task = async () => {
      const draft = drafts.current.get(field); if (!draft) return true;
      try {
        validateField(field, draft.value);
        const current = latest.current?.id === draft.item.id ? latest.current : draft.item;
        if (draft.value === draft.item[field]) { drafts.current.delete(field); update(); return true; }
        if (current[field] !== draft.item[field]) throw new Error('此字段已在别处修改。请保留草稿或放弃后重新编辑。');
        const result = await onSave(current, { [field]: draft.value });
        if (!result) throw new Error('保存失败，草稿已保留。请检查错误后重试。');
        const next = (result as Dashboard).items?.find(item => item.id === current.id);
        if (next) latest.current = next;
        if (drafts.current.get(field) === draft) drafts.current.delete(field);
        else { const newer = drafts.current.get(field); if (newer && next) newer.item = next; }
        setSaved(true); clearTimeout(flash.current); flash.current = setTimeout(() => setSaved(false), 1800); update(); return true;
      } catch (error) { const kept = drafts.current.get(field); if (kept) kept.error = error instanceof Error ? error.message : '操作失败，请重试。'; update(); return false; }
    };
    const pending = queue.current.then(task); queue.current = pending.catch(() => false); return pending;
  }
  return { active, saved, draft: active ? drafts.current.get(active) : undefined,
    sync(item: PracticeItem) { if (!latest.current || item.id !== latest.current.id || item.revision >= latest.current.revision) latest.current = item; },
    get(field: ItemField) { return drafts.current.get(field); },
    begin(item: PracticeItem, field: ItemField) { if (!drafts.current.has(field)) drafts.current.set(field, { item, field, value: item[field] }); setActive(field); update(); },
    change(field: ItemField, value: string) { const draft = drafts.current.get(field); if (draft) drafts.current.set(field, { ...draft, value, error: undefined }); update(); },
    revert(field: ItemField) { drafts.current.delete(field); if (active === field) setActive(null); update(); },
    save,
    async flush() {
      await queue.current;
      while (drafts.current.size) {
        const [field, draft] = drafts.current.entries().next().value!;
        if (draft.error || !await save(field)) return false;
      }
      return true;
    },
  };
}
export type FieldEditor = ReturnType<typeof useFieldEditor>;

export function EditableField({ item, field, editor }: { item: PracticeItem; field: ItemField; editor: FieldEditor }) {
  const { t } = useLanguage(), click = useRef<ReturnType<typeof setTimeout>>(undefined);
  editor.sync(item);
  useEffect(() => () => clearTimeout(click.current), []);
  const draft = editor.get(field), open = editor.active === field || !!draft?.error;
  // Single-line values: Enter saves instead of inserting a line break.
  const Control = field === 'code' || field === 'reference_url' ? Input : Textarea;
  const label = t(labels[field]), value = field === 'code' ? displayCode(item) : item[field];
  const begin = () => { clearTimeout(click.current); click.current = setTimeout(() => { if (!window.getSelection()?.toString()) editor.begin(item, field); }, 220); };
  const plain = <div role="button" tabIndex={0} aria-label={t('编辑{0}', label)} className={`min-h-9 cursor-text whitespace-pre-wrap break-words rounded-sm py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring ${field === 'prompt' ? 'text-xl font-semibold leading-9' : field === 'code' ? 'font-mono text-sm text-muted-foreground' : 'text-sm leading-7'}`} onClick={begin} onDoubleClick={() => clearTimeout(click.current)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); editor.begin(item, field); } }}>{value || <span className="text-muted-foreground">{t('添加{0}', label)}</span>}</div>;
  return <div className="min-w-0">
    {open && draft ? <><Control autoFocus aria-label={label} placeholder={field === 'code' ? questionCode(item) : undefined} maxLength={fieldLimits[field]} value={draft.value} className={`min-h-9 resize-none border-transparent bg-transparent px-0 shadow-none ${Control === Textarea ? '[field-sizing:content] ' : ''}${field === 'code' ? '!w-40 ' : ''}${field === 'prompt' ? 'text-xl font-semibold leading-9' : 'text-sm leading-7'}`} onChange={event => editor.change(field, event.target.value)} onBlur={() => { if (!editor.get(field)?.error) void editor.save(field); }} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); editor.revert(field); } else if (event.key === 'Enter' && Control === Input && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.blur(); } }}/>
      {draft.error && <FieldError field={field} editor={editor}/>}</> : field === 'script' && !!value ? <details><summary className="min-h-9 cursor-pointer text-sm text-muted-foreground">{t('展开查看')}</summary>{plain}</details> : plain}
    {field === 'reference_url' && item.reference_url && <a href={item.reference_url} target="_blank" rel="noopener noreferrer" aria-label={t('打开参考链接')} className="inline-flex h-9 w-9 items-center justify-center text-muted-foreground"><ExternalLink size={14}/></a>}
    {field === 'code' && item.code && <p className="text-xs text-muted-foreground">{questionCode(item)}</p>}
  </div>;
}

export function FieldError({ field, editor }: { field: ItemField; editor: FieldEditor }) {
  const { t } = useLanguage(), error = editor.get(field)?.error;
  return error ? <div role="alert" className="space-y-1 text-xs text-destructive"><p>{t(error)}</p><Button variant="ghost" onClick={() => void editor.save(field)}>{t('重试')}</Button><Button variant="ghost" onClick={() => editor.revert(field)}>{t('放弃草稿')}</Button></div> : null;
}

export function TypeInput({ value, onChange, disabled = false }: { value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const { t } = useLanguage(), id = useId();
  return <><Input aria-label={t('题目分类')} list={id} maxLength={40} value={value} disabled={disabled} onChange={event => onChange(event.target.value)}/><datalist id={id}>{questionTypes.map(type => <option key={type} value={type}>{t(type)}</option>)}</datalist></>;
}

export default function ItemFields({ item, editor }: { item: PracticeItem; editor: FieldEditor; busy: boolean; onDone?: () => void }) {
  const { t } = useLanguage();
  return <div className="space-y-5"><EditableField item={item} field="prompt" editor={editor}/>{(['outline', 'script', 'reference_url'] as const).map(field => <section key={field} className="space-y-1"><h3 className="text-base font-semibold">{t(labels[field])}</h3><EditableField item={item} field={field} editor={editor}/></section>)}
    {editor.saved && <div role="status" className="pointer-events-none fixed bottom-4 right-5 z-50 rounded-md border bg-background px-3 py-2 text-xs text-muted-foreground shadow-sm">{t('已保存')}</div>}
  </div>;
}
