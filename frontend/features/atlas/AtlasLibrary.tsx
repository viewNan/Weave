'use client';
import { useLanguage } from '../../shared/i18n/LanguageProvider';

import { useEffect, useMemo, useState } from 'react';
import { Map, Plus, Search, Trash2 } from 'lucide-react';
import { PageActions } from '../../components/PageActions';
import { Button } from '../../components/ui/button';
import { Dialog } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import type { AtlasMap } from './maps';
import { atlasRequest } from './client';
import { atlasExamples, exampleThumbnail } from './examples';
import type { AtlasDocument } from './model';

export default function AtlasLibrary() {
  const { t, language } = useLanguage();

  const [maps, setMaps] = useState<AtlasMap[]>([]);
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [tags, setTags] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    atlasRequest<AtlasMap[]>().then(setMaps).catch(error => setError(error.message)).finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => maps.filter(map =>
    `${map.title} ${map.summary} ${map.tags.join(' ')}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())), [maps, query]);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const map = await atlasRequest<AtlasMap>('', 'POST', {
        title, summary, tags: tags.split(',').map(tag => tag.trim()).filter(Boolean),
      });
      setMaps(current => [map, ...current]);
      setTitle(''); setSummary(''); setTags(''); setCreating(false);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  async function remove(map: AtlasMap) {
    if (!confirm(t("删除「{0}」？", map.title))) return;
    setBusy(true); setError('');
    try {
      await atlasRequest(`/${encodeURIComponent(map.id)}`, 'DELETE');
      setMaps(current => current.filter(item => item.id !== map.id));
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  async function addExamples() {
    setBusy(true); setError('');
    try {
      for (const item of atlasExamples) {
        if (maps.some(map => map.title === item.title)) continue;
        const map = await atlasRequest<AtlasMap>('', 'POST', { title: item.title, summary: item.summary, tags: item.tags });
        try {
          await atlasRequest<AtlasDocument>(`/${encodeURIComponent(map.id)}/document`, 'PUT',
            { ...item.document, thumbnail: exampleThumbnail(item.document) });
        } catch (cause) {
          await atlasRequest(`/${encodeURIComponent(map.id)}`, 'DELETE');
          throw cause;
        }
        setMaps(current => [{ ...map, thumbnail: exampleThumbnail(item.document) }, ...current]);
      }
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  return <div className="pb-16"><h1 className="sr-only">Atlas</h1>
    <PageActions>{!atlasExamples.every(item => maps.some(map => map.title === item.title)) && <Button variant="ghost" className="max-sm:hidden" disabled={busy || loading} onClick={() => void addExamples()}>{t("添加示例图")}</Button>}
      <Button className="max-sm:!w-10 max-sm:!px-0" aria-label={t("新建 Atlas")} title={t("新建 Atlas")} onClick={() => setCreating(true)}><Plus size={16} /><span className="hidden sm:inline">{t("新建 Atlas")}</span></Button></PageActions>
    <div className="flex items-center gap-2 border-b px-4 text-muted-foreground sm:px-6"><Search className="shrink-0" size={16} aria-hidden="true"/><input className="h-11 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground md:h-10" aria-label={t("搜索标题、说明或标签")} placeholder={t("搜索标题、说明或标签")} value={query} onChange={event => setQuery(event.target.value)} /></div>
    {creating && <Dialog title={t("新建设计图")} closeLabel={t("关闭")} size="sm" onClose={() => { if (!busy) setCreating(false); }}><form className="grid gap-4" onSubmit={event => void create(event)}>{error && <p role="alert" className="text-sm text-destructive">{t(error)}</p>}<label className="grid gap-1.5 text-sm">{t("标题")}<Input autoFocus value={title} onChange={event => setTitle(event.target.value)} maxLength={100} required /></label><label className="grid gap-1.5 text-sm">{t("一句话说明")}<Input value={summary} onChange={event => setSummary(event.target.value)} maxLength={300} /></label><label className="grid gap-1.5 text-sm">{t("标签（用逗号分隔）")}<Input value={tags} onChange={event => setTags(event.target.value)} placeholder={t("架构, Agent")} /></label><div className="flex justify-end"><Button disabled={busy || !title.trim()}>{busy ? t("正在保存…") : t("创建")}</Button></div></form></Dialog>}
    {error && !creating && <p role="alert" className="border-b bg-destructive/5 px-4 py-2.5 text-sm text-destructive sm:px-6">{t(error)}</p>}
    {loading ? <p className="px-4 py-6 text-sm text-muted-foreground sm:px-6">{t("正在读取 Atlas…")}</p> : filtered.length ? <ul className="grid gap-x-6 gap-y-8 px-4 py-6 sm:grid-cols-2 sm:px-6 xl:grid-cols-3">{filtered.map(map => <li key={map.id} className="min-w-0">
      <a href={`/console/atlas/${map.id}`} className="group block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="flex aspect-[16/10] items-center justify-center overflow-hidden rounded-md border bg-muted text-muted-foreground group-hover:border-input">{map.thumbnail ? <img src={map.thumbnail} alt="" className="h-full w-full object-cover" /> : <Map size={36} strokeWidth={1.2} />}</span><span className="mt-3 block truncate text-base font-semibold group-hover:underline">{map.title}</span></a>
      <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{map.summary || t("暂无说明")}</p>
      <div className="mt-1 flex items-center gap-3 text-[13px] text-muted-foreground"><span className="min-w-0 truncate">{map.tags.join('、')}</span><time className="ml-auto shrink-0 tabular-nums" dateTime={map.updatedAt}>{t("更新于")} {new Date(map.updatedAt).toLocaleDateString(language)}</time><Button variant="ghost" size="icon" className="shrink-0" aria-label={t("删除 {0}", map.title)} title={t("删除 {0}", map.title)} disabled={busy} onClick={() => void remove(map)}><Trash2 size={15}/></Button></div></li>)}</ul> : <p className="py-16 text-center text-sm text-muted-foreground">{query ? t("没有匹配的设计图。") : t("还没有设计图。创建一张 Atlas 开始整理。")}</p>}
  </div>;
}
