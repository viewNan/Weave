'use client';
import { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { pageName, type Letter } from '../../../features/demo/guestbook';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { unreachable } from '../../../shared/network';

async function call<T>(method: string, body?: unknown): Promise<T> {
  const response = await fetch('/api/internal/guestbook', { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }).catch(unreachable);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error ?? '数据服务暂不可用，请稍后重试。');
  return result;
}

/** Production only: the letters visitors left on the demo site. */
export default function GuestbookConsole() {
  const { t, language } = useLanguage();
  const [letters, setLetters] = useState<Letter[] | null>(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setLetters((await call<{ letters: Letter[] }>('GET')).letters); setError(''); }
    catch (cause) { setError((cause as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function remove(letter: Letter) {
    if (!window.confirm(t('删除这条留言？演示站上会立刻消失，不能恢复。'))) return;
    setDeleting(letter.id);
    try {
      await call('DELETE', { id: letter.id });
      setLetters(current => current?.filter(item => item.id !== letter.id) ?? null);
      setError('');
    } catch (cause) { setError((cause as Error).message); }
    finally { setDeleting(null); }
  }

  return <div className="pb-16"><h1 className="sr-only">{t('演示站留言')}</h1>
    <p className="border-b px-4 py-2.5 text-[13px] text-muted-foreground sm:px-6">{t('访客在演示站留下的信，最新的在前。')}</p>
    {error && <div role="alert" className="flex items-center justify-between gap-3 border-b bg-destructive/5 px-4 py-2 text-sm text-destructive sm:px-6"><span>{t(error)}</span><Button variant="outline" size="sm" className="shrink-0" onClick={load}>{t('重试')}</Button></div>}
    {!letters && !error && <p className="px-4 py-6 text-sm text-muted-foreground sm:px-6">{t('加载中…')}</p>}
    {letters && !letters.length && <p className="py-16 text-center text-sm text-muted-foreground">{t('还没有留言。')}</p>}
    {!!letters?.length && <ul className="divide-y border-b">{letters.map(letter => <li key={letter.id} className="grid gap-x-6 gap-y-1 px-4 py-4 hover:bg-muted sm:px-6 md:grid-cols-[11rem_minmax(0,1fr)_auto]">
      <div className="text-[13px] leading-6 text-muted-foreground [overflow-wrap:anywhere]"><p className="text-sm font-medium text-foreground">{letter.name || t('匿名访客')}</p><p>{t(pageName(letter.page))}</p><p className="tabular-nums">{new Date(letter.created_at).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })}</p></div>
      <p className="max-w-[42rem] whitespace-pre-wrap text-[15px] leading-7 [overflow-wrap:anywhere]">{letter.message}</p>
      <Button variant="ghost" size="icon" className="shrink-0 justify-self-end text-muted-foreground" aria-label={t('删除')} title={t('删除')} disabled={deleting === letter.id} onClick={() => remove(letter)}><Trash2 size={16}/></Button>
    </li>)}</ul>}
  </div>;
}
