'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { unreachable } from '../../../shared/network';
import { dateLocale } from '../../../shared/i18n/messages';
import { displayName, questionCode, type ImportChange, type ImportFields, type ImportRecord } from '../domain';

const fieldLabels: Record<keyof ImportFields, string> = { question_type: '题目分类', group: '大分类', prompt: '题目', outline: '关键词提示', code: '展示编号 code', script: '参考稿', reference_url: '参考链接' };

/** Added and updated questions with the text before and after, used by the preview and the archive. */
export function ChangeList({ changes }: { changes: ImportChange[] }) {
  const { t } = useLanguage();
  return <ul className="divide-y rounded-md border">{changes.map((change, index) => {
    const fields = (Object.keys(change.after) as (keyof ImportFields)[]).filter(key => change.before ? change.before[key] !== change.after[key] : !!change.after[key]);
    return <li key={index}><details className="px-3"><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
      <Badge variant={change.kind === 'added' ? 'default' : 'outline'} className="shrink-0">{t(change.kind === 'added' ? '新增' : '更新')}</Badge>
      {change.question_number !== null && <span className="shrink-0 font-mono text-xs text-muted-foreground">{questionCode({ question_number: change.question_number })}</span>}
      <span className="min-w-0 flex-1 truncate">{change.after.prompt}</span>
      <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{change.before && fields.map(key => t(fieldLabels[key])).join(' · ')}</span>
    </summary><div className="space-y-3 pb-3">{fields.map(key => <div key={key} className="space-y-1"><p className="text-xs font-medium text-muted-foreground">{t(fieldLabels[key])}</p>
      {change.before && <div className="rounded-md bg-muted/60 p-2"><p className="text-xs text-muted-foreground">{t('改前')}</p><p className="whitespace-pre-wrap break-words text-sm leading-6">{change.before[key] || t('（空）')}</p></div>}
      <div className="rounded-md border p-2">{change.before && <p className="text-xs text-muted-foreground">{t('改后')}</p>}<p className="whitespace-pre-wrap break-words text-sm leading-6">{change.after[key] || t('（空）')}</p></div>
    </div>)}</div></details></li>;
  })}</ul>;
}

async function read<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-store' }).catch(unreachable), data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || '操作失败，请重试。');
  return data;
}

export function ImportHistory({ endpoint }: { endpoint: string }) {
  const { t, language } = useLanguage();
  const [records, setRecords] = useState<ImportRecord[] | null>(null), [selected, setSelected] = useState<ImportRecord | null>(null);
  const [changes, setChanges] = useState<ImportChange[] | null>(null), [error, setError] = useState('');
  useEffect(() => { void read<{ imports: ImportRecord[] }>(`${endpoint}?imports=1`).then(result => setRecords(result.imports)).catch(value => setError(value.message)); }, [endpoint]);
  useEffect(() => {
    let active = true; setChanges(null);
    if (selected) void read<{ changes: ImportChange[] }>(`${endpoint}?importId=${encodeURIComponent(selected.id)}`).then(result => { if (active) setChanges(result.changes); }).catch(value => { if (active) setError(value.message); });
    return () => { active = false; };
  }, [endpoint, selected]);
  const dateTime = (value: string) => new Intl.DateTimeFormat(dateLocale(language), { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value));
  const summary = (record: ImportRecord) => t('新增 {0} 道 · 更新 {1} 道 · 未变 {2} 道', record.added, record.updated, record.unchanged);
  if (error) return <p role="alert" className="text-sm text-destructive">{t(error)}</p>;
  if (selected) return <>
    <Button variant="ghost" className="h-11" onClick={() => setSelected(null)}><ArrowLeft size={15}/>{t('全部导入记录')}</Button>
    <div><p className="text-sm font-medium">{dateTime(selected.created_at)} · {displayName(selected.set_name, t)}</p><p className="text-xs text-muted-foreground">{summary(selected)}</p></div>
    {changes ? <ChangeList changes={changes}/> : <p className="text-sm">{t('加载中…')}</p>}
  </>;
  if (!records) return <p className="text-sm">{t('加载中…')}</p>;
  if (!records.length) return <p className="text-sm text-muted-foreground">{t('还没有导入记录。')}</p>;
  return <><p className="text-xs text-muted-foreground">{t('保存最近的导入及改前改后内容；显示最近 100 次。')}</p><ul className="divide-y rounded-md border">{records.map(record => <li key={record.id}><button type="button" className="block min-h-14 w-full px-3 py-2 text-left hover:bg-muted/40" onClick={() => setSelected(record)}><span className="block text-sm font-medium">{dateTime(record.created_at)} · {displayName(record.set_name, t)}</span><span className="block text-xs text-muted-foreground">{summary(record)}</span></button></li>)}</ul></>;
}
