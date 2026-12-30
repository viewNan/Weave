'use client';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { useMemo, useState } from 'react';
import { FileText, Search } from 'lucide-react';
import type { DocumentSummary } from '../../../domain/document';
// The homepage stylesheet also styles bare table cells, hence the `!`.
const cell = '!h-11 whitespace-nowrap !border-b !border-border !px-4 !py-0';
/** Columns a phone has no room for. */
const hidden: Record<number, string> = { 1: 'max-md:hidden', 2: 'max-md:hidden' };
export default function FilesConsole({ documents }: { documents: DocumentSummary[] }) {
  const { t } = useLanguage();
 const [query,setQuery]=useState('');const shown=useMemo(()=>documents.map(d=>({...d,name:t(d.name),project:t(d.project),updated:t(d.updated)})),[documents,t]);const filtered=useMemo(()=>shown.filter(d=>`${d.name} ${d.project}`.toLowerCase().includes(query.toLowerCase())),[shown,query]); return <div className="pb-16"><h1 className="sr-only">{t("Files")}</h1>
  <div className="flex items-center gap-2 border-b px-4 text-muted-foreground"><Search className="shrink-0" size={16} aria-hidden="true"/><input className="h-11 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground md:h-10" aria-label={t("Search files...")} placeholder={t("Search files...")} value={query} onChange={e=>setQuery(e.target.value)}/><span className="shrink-0 text-[13px] tabular-nums">{t("{0} documents", filtered.length)}</span></div>
  {!!filtered.length&&<div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="bg-muted">{["Name","Project","Version","Updated","Size"].map((name,index)=><th key={name} className={`${cell} !h-9 !text-[13px] !font-medium !text-muted-foreground ${index===0?'':index===4?'!text-right':hidden[index]??''}`}>{t(name)}</th>)}</tr></thead><tbody>{filtered.map(doc=><tr className="hover:bg-muted" key={doc.id}><td className={`${cell} w-full max-w-0`}><span className="flex min-w-0 items-center gap-2.5 font-medium"><FileText className="shrink-0 text-muted-foreground" size={16}/><span className="truncate">{doc.name}</span></span></td><td className={`${cell} text-muted-foreground ${hidden[1]}`}>{doc.project}</td><td className={`${cell} tabular-nums text-muted-foreground ${hidden[2]}`}>v{doc.version}</td><td className={`${cell} tabular-nums text-muted-foreground`}>{doc.updated}</td><td className={`${cell} text-right tabular-nums text-muted-foreground`}>{doc.size}</td></tr>)}</tbody></table></div>}
  {!filtered.length&&<p className="py-16 text-center text-sm text-muted-foreground">{t("No files match your search.")}</p>}</div>; }
