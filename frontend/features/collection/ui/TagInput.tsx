'use client';
import { useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { focus } from './lists';

const split = (value: string) => value.split(/[、,，#\n]/u).map(tag => tag.trim()).filter(Boolean), SHOWN = 10;
/** One field for tags: typing narrows down the known ones, Enter adds. Known tags show only while the field is in use. `known` has the most used first. */
export default function TagInput({ value, known, onChange, autoFocus }: { value: string[]; known: string[]; onChange: (tags: string[]) => void; autoFocus?: boolean }) {
  const { t } = useLanguage(), [typed, setTyped] = useState(''), [active, setActive] = useState(false), wanted = typed.trim().toLowerCase();
  const has = (tag: string) => value.some(own => own.toLowerCase() === tag.toLowerCase());
  const offered = known.filter(tag => !has(tag) && tag.toLowerCase().includes(wanted)).slice(0, SHOWN);
  function add(tags: string[]) {
    setTyped('');
    // A tag that exists keeps the way it is written.
    const added = tags.map(tag => known.find(other => other.toLowerCase() === tag.toLowerCase()) ?? tag).filter((tag, index, all) => !has(tag) && all.indexOf(tag) === index);
    if (added.length) onChange([...value, ...added]);
  }
  function press(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') { event.preventDefault(); add(split(typed)); }
    if (event.key === 'Backspace' && !typed && value.length) onChange(value.slice(0, -1));
  }
  return <div onFocus={() => setActive(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setActive(false); }}><div className="flex flex-wrap items-center gap-1.5 rounded-md border border-input bg-background p-1.5 focus-within:ring-2 focus-within:ring-ring">
    {value.map(tag => <span key={tag} className="inline-flex h-8 items-center rounded-md bg-accent pl-2 text-sm md:h-7">{tag}<button type="button" aria-label={t('去掉标签「{0}」', tag)} title={t('去掉标签「{0}」', tag)} className={`grid h-8 w-7 place-items-center rounded-md text-muted-foreground hover:text-foreground md:h-7 ${focus}`} onClick={() => onChange(value.filter(other => other !== tag))}><X size={14} /></button></span>)}
    <input autoFocus={autoFocus} aria-label={t('标签')} placeholder={value.length && active ? '' : value.length ? t('加标签') : t('输入标签，回车添加')} maxLength={200} value={typed} className="h-8 min-w-24 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground md:h-7 md:text-sm" onChange={event => setTyped(event.target.value)} onKeyDown={press} onBlur={() => add(split(typed))} /></div>
    {/* The field keeps its focus, so a half-typed word is not added when a tag below is picked. */}
    {active && offered.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5" onMouseDown={event => event.preventDefault()}>{offered.map(tag => <button key={tag} type="button" className={`h-9 rounded-md border px-2.5 text-[13px] text-muted-foreground hover:bg-accent hover:text-foreground md:h-7 ${focus}`} onClick={() => add([tag])}>{tag}</button>)}</div>}
  </div>;
}
