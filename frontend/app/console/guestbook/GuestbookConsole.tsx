'use client';
import { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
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

  return <div className="mx-auto w-full max-w-4xl space-y-6 p-6 md:p-10">
    <div><h1 className="text-3xl font-semibold tracking-tight">{t('演示站留言')}</h1><p className="mt-2 text-muted-foreground">{t('访客在演示站留下的信，最新的在前。')}</p></div>
    {error && <div role="alert" className="flex items-center justify-between gap-3 text-sm text-destructive"><span>{t(error)}</span><Button variant="outline" size="sm" className="shrink-0" onClick={load}>{t('重试')}</Button></div>}
    {!letters && !error && <p className="text-sm text-muted-foreground">{t('加载中…')}</p>}
    {letters && !letters.length && <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t('还没有留言。')}</p>}
    {!!letters?.length && <Card><ul className="divide-y">{letters.map(letter => <li key={letter.id} className="flex items-start gap-3 px-4 py-3 sm:px-6">
      <div className="min-w-0 flex-1">
        <p className="whitespace-pre-wrap text-sm leading-6 [overflow-wrap:anywhere]">{letter.message}</p>
        <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">{[letter.name || t('匿名访客'), t(pageName(letter.page)), new Date(letter.created_at).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })].join('、')}</p>
      </div>
      <Button variant="outline" size="sm" className="shrink-0" aria-label={t('删除')} disabled={deleting === letter.id} onClick={() => remove(letter)}><Trash2 size={15}/><span className="hidden sm:inline">{t('删除')}</span></Button>
    </li>)}</ul></Card>}
  </div>;
}
