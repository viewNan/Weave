'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Ellipsis, Play, Plus } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Checkbox } from '../../../components/ui/checkbox';
import { DropdownMenu, DropdownMenuItem } from '../../../components/ui/dropdown-menu';
import { Input } from '../../../components/ui/input';
import { Textarea } from '../../../components/ui/textarea';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { unreachable } from '../../../shared/network';
import { displayName, companyProgress, daysBetween, displayCode, fluentProgress, type CompanyItem, type Dashboard, type PracticeCompany, type PracticeInterview, type PracticeItem } from '../domain';
import { ProgressDots } from './PracticeViews';

type Mutate = (body: Record<string, unknown>) => Promise<unknown>;

/** The tab's top level: one white list of companies, newest interview first. */
export function CompanyList({ data, busy, onOpen, onCreate, onConvert }: {
  data: Dashboard; busy: boolean; onOpen: (id: string) => void; onCreate: () => void; onConvert: (templateId: string) => void;
}) {
  const { t } = useLanguage(), today = data.day;
  const active = data.companies.filter(company => !company.archived), archived = data.companies.filter(company => company.archived);
  const templates = data.templates.filter(template => !template.archived);
  const nextInterview = (company: PracticeCompany) => data.interviews.filter(interview => !interview.archived && interview.company_id === company.id && interview.day >= today).map(interview => interview.day).sort()[0];
  const sorted = [...active].sort((a, b) => (nextInterview(a) ?? '9999').localeCompare(nextInterview(b) ?? '9999'));
  const row = (company: PracticeCompany) => {
    const rows = data.companyItems.filter(item => item.company_id === company.id), { passed, total } = companyProgress(rows), next = nextInterview(company);
    const days = next ? daysBetween(today, next) : null;
    return <li key={company.id}><button type="button" className="flex min-h-14 w-full min-w-0 items-center gap-3 px-4 py-2 text-left hover:bg-muted md:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" disabled={busy} onClick={() => onOpen(company.id)}>
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{company.name}</span>
      {days !== null && <span title={next} className={`shrink-0 text-xs tabular-nums ${days <= 2 ? 'font-semibold text-red-600' : 'text-muted-foreground'}`}>{days === 0 ? t('今天面试') : t('{0} 天后面试', days)}</span>}
      <span className="w-20 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{total ? t('{0}/{1} 已通过', passed, total) : t('还没有题')}</span>
    </button></li>;
  };
  return <div className="pb-4">
    <div className="flex items-center gap-2 border-b px-4 py-2">
      <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{t('每家公司一张清单：可以用原题，也可以写本公司版回答。')}</p>
      <Button variant="outline" className="shrink-0" disabled={busy} onClick={onCreate}><Plus size={16}/>{t('新建企业')}</Button>
    </div>
    {sorted.length ? <ul className="divide-y border-b">{sorted.map(row)}</ul>
      : <div className="m-4 rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">{t('还没有企业清单。添加面试时填的公司也会出现在这里。')}</div>}
    {templates.length > 0 && <div className="flex min-w-0 items-center gap-2 border-b px-4 py-2 text-sm">
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{t('旧的题号模板可以转成企业清单，进度保留。')}</span>
      <select aria-label={t('把模板转成企业清单')} className="h-10 max-w-44 rounded-md md:h-8 border border-input bg-background px-2 text-xs text-muted-foreground" value="" disabled={busy} onChange={event => { if (event.target.value) onConvert(event.target.value); }}>
        <option value="">{t('转换模板…')}</option>{templates.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}</select>
    </div>}
    {archived.length > 0 && <details className="px-4 text-sm"><summary className="min-h-11 cursor-pointer py-3 text-xs text-muted-foreground">{t('已归档企业（{0}）', archived.length)}</summary>
      <ul className="divide-y rounded-md border">{archived.map(company => <li key={company.id}><button type="button" className="flex min-h-11 w-full items-center px-3 text-left text-sm text-muted-foreground hover:bg-muted/30" onClick={() => onOpen(company.id)}><span className="min-w-0 flex-1 truncate">{company.name}</span></button></li>)}</ul>
    </details>}
  </div>;
}

const rowLabel = (row: CompanyItem) => row.variant_id ? '本公司版' : row.own ? '专属' : row.hidden ? '已归档大类' : '';

/** One company: its interviews, how ready the list is, and the list itself grouped by category. */
export function CompanyDetail({ data, company, busy, onBack, onMutate, onStart, onOpenRow, onAdd, onInterview, onRename }: {
  data: Dashboard; company: PracticeCompany; busy: boolean; onBack: () => void; onMutate: Mutate; onStart: (rows: CompanyItem[]) => void;
  onOpenRow: (row: CompanyItem) => void; onAdd: () => void; onInterview: (interview?: PracticeInterview) => void; onRename: () => void;
}) {
  const { t } = useLanguage(), today = data.day;
  const rows = data.companyItems.filter(row => row.company_id === company.id);
  const { passed, total } = companyProgress(rows), open = rows.filter(row => fluentProgress(row).status !== 'passed');
  const interviews = data.interviews.filter(interview => !interview.archived && interview.company_id === company.id && interview.day >= today).sort((a, b) => a.day.localeCompare(b.day));
  const groups = [...new Map(rows.map(row => [row.group_id, displayName(row.group_name, t)])).entries()];
  const remove = (row: CompanyItem) => { if (window.confirm(t('从这家公司的清单移出？题目和练习记录都会保留。'))) void onMutate({ action: 'company_items', mode: 'remove', companyId: company.id, itemIds: [row.id] }); };
  return <div>
    <div className="flex min-w-0 items-center gap-1 px-2 pt-4 md:px-3">
      <Button variant="ghost" size="icon" className="shrink-0" aria-label={t('返回企业列表')} title={t('返回企业列表')} onClick={onBack}><ArrowLeft size={18}/></Button>
      <h2 className="min-w-0 flex-1 truncate text-xl font-semibold tracking-tight">{company.name}{company.archived ? ` · ${t('已归档')}` : ''}</h2>
      <DropdownMenu label={t('更多：{0}', company.name)} disabled={busy} trigger={<Ellipsis size={18}/>}>{close => <>
        <DropdownMenuItem onClick={() => { close(); onRename(); }}>{t('重命名')}</DropdownMenuItem>
        <DropdownMenuItem onClick={() => { close(); onInterview(); }}>{t('添加面试')}</DropdownMenuItem>
        <DropdownMenuItem onClick={() => { close(); if (company.archived || window.confirm(t('归档这家公司？清单和练习记录都会保留。'))) void onMutate({ action: 'company', mode: company.archived ? 'restore' : 'archive', id: company.id }); }}>{t(company.archived ? '恢复' : '归档')}</DropdownMenuItem>
      </>}</DropdownMenu>
    </div>
    {interviews.length > 0 && <div className="mt-3 divide-y border-t">{interviews.map(interview => { const days = daysBetween(today, interview.day);
      return <button key={interview.id} type="button" className="flex w-full min-w-0 items-center gap-3 px-4 py-2.5 text-left hover:bg-muted" disabled={busy} onClick={() => onInterview(interview)}>
        <span title={interview.day} className={`w-14 shrink-0 text-sm font-semibold tabular-nums ${days <= 2 ? 'text-red-600' : 'text-foreground'}`}>{days === 0 ? t('今天') : t('{0} 天后', days)}</span>
        <span className="min-w-0 flex-1 truncate text-sm">{interview.stage || t('面试')}</span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{interview.day}</span>
      </button>; })}</div>}
    <div className={`flex flex-wrap items-center gap-2 border-y px-4 py-2 ${interviews.length ? '' : 'mt-3'}`}>
      <span className="mr-auto text-sm text-muted-foreground tabular-nums">{t('已通过 {0} / {1} 题', passed, total)}</span>
      <Button variant="outline" disabled={busy || !!company.archived} onClick={onAdd}><Plus size={16}/>{t('添加题目')}</Button>
      <Button disabled={busy || !open.length} onClick={() => onStart(open)}><Play size={15}/>{t('练习未通过的 {0} 题', open.length)}</Button>
    </div>
    {!rows.length ? <div className="m-4 rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">{t('清单还是空的。点「添加题目」从题库里挑，或者新建这家公司专属的题。')}</div>
      : <div className="border-b">{groups.map(([groupId, name]) => <section key={groupId} aria-label={name} className="border-b last:border-b-0">
        <h3 className="sticky top-[57px] z-[5] flex min-h-9 items-center gap-2 border-b bg-muted px-4 text-sm font-semibold md:top-[43px]"><span className="min-w-0 truncate">{name}</span><span className="text-xs font-normal tabular-nums text-muted-foreground">{rows.filter(row => row.group_id === groupId).length}</span></h3>
        <ul className="divide-y">{rows.filter(row => row.group_id === groupId).map(row => { const label = rowLabel(row);
          return <li key={row.id} className="flex items-center gap-1 pr-2 hover:bg-muted">
            <button type="button" className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 pl-4 md:min-h-11 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" onClick={() => onOpenRow(row)}>
              <span title={displayCode(row)} className="min-w-[3.5rem] max-w-20 shrink-0 truncate font-mono text-xs text-muted-foreground">{displayCode(row)}</span>
              <span className="min-w-0 flex-1 truncate text-sm">{row.prompt}</span>
              {label && <span className="shrink-0 text-xs text-muted-foreground">{t(label)}</span>}
            </button>
            <ProgressDots item={row}/>
            <DropdownMenu label={t('更多：{0}', row.prompt)} disabled={busy} triggerClassName="w-10 shrink-0 !border-transparent !bg-transparent !px-0 md:w-8" trigger={<Ellipsis size={16}/>}>{close => <>
              {!row.own && (row.variant_id
                ? <DropdownMenuItem onClick={() => { close(); if (window.confirm(t('改回通用回答？本公司版的内容和练习记录会保留，之后可以再改回来。'))) void onMutate({ action: 'variant', mode: 'shared', companyId: company.id, itemId: row.id }); }}>{t('改回通用回答')}</DropdownMenuItem>
                : <DropdownMenuItem onClick={() => { close(); void onMutate({ action: 'variant', mode: 'open', companyId: company.id, itemId: row.id }); }}>{t('改用本公司版')}</DropdownMenuItem>)}
              <DropdownMenuItem className="text-destructive" onClick={() => { close(); remove(row); }}>{t('移出清单')}</DropdownMenuItem>
            </>}</DropdownMenu>
          </li>; })}</ul>
      </section>)}</div>}
  </div>;
}

/** Picks questions from every bank, or writes a new one that only this company asks. */
export function AddQuestions({ company, endpoint, setIds, companySetId, inList, busy, onMutate, onDone }: {
  company: PracticeCompany; endpoint: string; setIds: string[]; companySetId: string; inList: Set<string>; busy: boolean; onMutate: Mutate; onDone: () => void;
}) {
  const { t } = useLanguage();
  const [all, setAll] = useState<Dashboard | null>(null), [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<'general' | 'company' | 'new'>('general'), [search, setSearch] = useState(''), [picked, setPicked] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState({ prompt: '', code: '', question_type: '' });
  useEffect(() => {
    let active = true;
    void fetch(`${endpoint}?setIds=${setIds.map(encodeURIComponent).join(',')}`, { cache: 'no-store' }).catch(unreachable).then(async response => { const value = await response.json().catch(() => null); if (!response.ok || !value) throw new Error(value?.error || '加载失败，请重试。'); if (active) setAll(value); })
      .catch(error => { if (active) setLoadError(error instanceof Error ? error.message : '加载失败，请重试。'); });
    return () => { active = false; };
  }, [endpoint, setIds.join(',')]);
  const choices = useMemo(() => {
    if (!all) return [];
    const groups = new Map(all.groups.filter(group => !group.archived).map(group => [group.id, group]));
    const query = search.trim().toLowerCase();
    return all.items.filter(item => !item.archived && groups.has(item.group_id) && ((groups.get(item.group_id)!.set_id === companySetId) === (tab === 'company'))
      && (!query || `${displayCode(item)} ${item.code} ${item.prompt}`.toLowerCase().includes(query)))
      .map(item => ({ item, group: groups.get(item.group_id)!.name }));
  }, [all, companySetId, search, tab]);
  const grouped = [...Map.groupBy(choices, choice => choice.group).entries()];
  const toggle = (item: PracticeItem) => setPicked(current => { const copy = new Set(current); if (!copy.delete(item.id)) copy.add(item.id); return copy; });
  const tabButton = (key: typeof tab, label: string) => <button key={key} type="button" aria-pressed={tab === key} className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm ${tab === key ? 'border-primary font-semibold text-foreground' : 'border-transparent text-muted-foreground'}`} onClick={() => setTab(key)}>{t(label)}</button>;
  async function add() { if (await onMutate({ action: 'company_items', mode: 'add', companyId: company.id, itemIds: [...picked] })) onDone(); }
  async function create() { if (await onMutate({ action: 'company_question', companyId: company.id, ...draft })) onDone(); }
  return <div className="space-y-3">
    <div role="group" aria-label={t('题目来源')} className="flex overflow-x-auto border-b">{tabButton('general', '通用题库')}{tabButton('company', '企业题库')}{tabButton('new', '新建专属题')}</div>
    {tab === 'new' ? <form className="space-y-3" onSubmit={event => { event.preventDefault(); void create(); }}>
      <p className="text-xs text-muted-foreground">{t('只有这家公司会问的题，放在「{0}｜专属」分类里。', company.name)}</p>
      <label className="block space-y-1 text-sm"><span>{t('题目')}</span><Textarea required maxLength={4000} value={draft.prompt} onChange={event => setDraft({ ...draft, prompt: event.target.value })}/></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1 text-sm"><span>{t('题目编号（可选）')}</span><Input maxLength={40} value={draft.code} onChange={event => setDraft({ ...draft, code: event.target.value })}/></label>
        <label className="space-y-1 text-sm"><span>{t('题目分类（可选）')}</span><Input maxLength={40} value={draft.question_type} onChange={event => setDraft({ ...draft, question_type: event.target.value })}/></label>
      </div>
      <div className="flex justify-end"><Button disabled={busy || !draft.prompt.trim()}>{t('新建并加入清单')}</Button></div>
    </form> : <>
      <Input className="h-11" aria-label={t('搜索编号或题目')} placeholder={t('搜索')} value={search} onChange={event => setSearch(event.target.value)}/>
      {loadError ? <p role="alert" className="text-sm text-destructive">{t(loadError)}</p> : !all ? <p className="text-sm">{t('加载中…')}</p> : !choices.length ? <p className="text-sm text-muted-foreground">{t('没有符合条件的题目。')}</p> :
        <div className="max-h-[50dvh] overflow-y-auto rounded-md border">{grouped.map(([name, list]) => <section key={name}>
          <h3 className="sticky top-0 bg-muted px-3 py-1.5 text-xs font-semibold">{name}</h3>
          {list.map(({ item }) => { const listed = inList.has(item.id);
            return <label key={item.id} className={`flex min-h-11 items-center gap-3 px-3 py-1.5 text-sm ${listed ? 'text-muted-foreground' : 'cursor-pointer hover:bg-accent'}`}>
              <Checkbox checked={listed || picked.has(item.id)} disabled={listed} onChange={() => toggle(item)}/>
              <span className="w-16 shrink-0 truncate font-mono text-xs text-muted-foreground">{displayCode(item)}</span>
              <span className="min-w-0 flex-1 truncate">{item.prompt}</span>
              {listed && <span className="shrink-0 text-xs">{t('已在清单')}</span>}
            </label>; })}
        </section>)}</div>}
      {tab === 'company' && <p className="text-xs text-muted-foreground">{t('企业题库里的题加进来后，会自动用本公司版回答，原来的回答不受影响。')}</p>}
      <div className="flex justify-end"><Button disabled={busy || !picked.size} onClick={() => void add()}>{t('加入 {0} 题', picked.size)}</Button></div>
    </>}
  </div>;
}

/** Shown under a company row's fields: the shared answer it started from, read-only, to compare against. */
export function SharedAnswer({ row }: { row: CompanyItem }) {
  const { t } = useLanguage();
  if (!row.variant_id || (!row.shared_outline && !row.shared_script)) return null;
  return <details className="rounded-md border p-3 text-sm"><summary className="cursor-pointer text-xs text-muted-foreground">{t('通用回答（对照）')}</summary>
    {row.shared_outline && <p className="mt-2 whitespace-pre-wrap break-words">{row.shared_outline}</p>}
    {row.shared_script && <p className="mt-2 whitespace-pre-wrap break-words text-muted-foreground">{row.shared_script}</p>}
  </details>;
}
