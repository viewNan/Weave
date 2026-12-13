'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Pencil, ChevronDown, Copy, Download, History, Import, ListChecks, Ellipsis, Play, Plus, Settings2, Target } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Card, CardContent } from '../../../components/ui/card';
import { Checkbox } from '../../../components/ui/checkbox';
import { Dialog } from '../../../components/ui/dialog';
import { DropdownMenu, DropdownMenuItem } from '../../../components/ui/dropdown-menu';
import { Input } from '../../../components/ui/input';
import { Switch } from '../../../components/ui/switch';
import { Textarea } from '../../../components/ui/textarea';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { displayName, filterItems, isDeepDive, listItems, displayCode, displayCodeList, parseCodeList, ratingLabels, studyDay, type Rating, MAX_SCRIPT, nextStudyDayDelay, practiceQueue, type Attempt, type Dashboard, type PracticeInterview, type ImportChange, type PracticeGroup, type PracticeItem, type StatusFilter, type CompanyItem } from '../domain';
import { exportMarkdown, type PracticeExportSnapshot } from '../export';
import { withSuggestedTypes } from '../question-types';
import { unreachable } from '../../../shared/network';
import { importInstructions, parseImport, type ImportResult } from '../import-format';
import DetailContent from './DetailContent';
import FocusMode from './FocusMode';
import { TypeInput, useFieldEditor } from './ItemFields';
import { itemBody, itemUpdateBody, type ItemChanges } from '../item-edit';
import { ChangeList, ImportHistory } from './ImportViews';
import { PracticeList, selectStyle } from './PracticeViews';
import StrategyDrawer from './StrategyDrawer';
import { AddQuestions, CompanyDetail, CompanyList, SharedAnswer } from './CompanyViews';
import { InterviewForm, PlannerContent, TodayPanel, type PlanPrefill } from './PlannerViews';

type Preview = Pick<ImportResult, 'errors' | 'count'> & { added: number; updated: number; unchanged: number; changes: ImportChange[]; imported: boolean };
type Editor = { id?: string; groupId: string; prompt: string; outline: string; code: string; question_type: string; script: string; reference_url: string; sortOrder: number; starred: boolean; archived: boolean; revision?: number };
type Modal = 'import' | 'imports' | 'manage' | 'export' | 'goal' | 'custom' | 'plan' | 'interview' | 'company' | 'add-questions' | 'convert';
type Tab = 'today' | 'bank' | 'company';
const tabs: [Tab, string][] = [['today', '今天'], ['bank', '题库'], ['company', '企业']];
/** A company row's own answer, if it has one; bank questions and shared-answer rows have none. */
const variantOf = (item: PracticeItem) => ('variant_id' in item ? (item as CompanyItem).variant_id : null) ?? undefined;
const isCompanyRow = (item: PracticeItem): item is CompanyItem => 'company_id' in item;
async function request<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }).catch(unreachable);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || '操作失败，请重试。');
  return data;
}
const endpoint = '/api/internal/practice';

export default function PracticeWorkspace() {
  const { t, language } = useLanguage();
  const [data, setData] = useState<Dashboard | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false), lock = useRef(false), selectedSets = useRef<string[]>([]), loadVersion = useRef(0);
  const [status, setStatus] = useState<StatusFilter>('all'), [search, setSearch] = useState(''), [categoryId, setCategoryId] = useState('');
  const [session, setSession] = useState<{ key: number; queue: string[]; custom: boolean; companyId?: string } | null>(null), [strategy, setStrategy] = useState(false);
  const detailEditing = useFieldEditor(saveItem);
  const dataRef = useRef(data); dataRef.current = data;
  const visits = useRef(new Map<string, { id: string; day: string; until: number; detail: boolean }>());
  const [toast, setToast] = useState<{ itemId: string; id: string; rating: Rating } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [tab, setTab] = useState<Tab>('today'), [companyId, setCompanyId] = useState<string | null>(null), [detailCompany, setDetailCompany] = useState<string | null>(null);
  const [companyForm, setCompanyForm] = useState<{ id?: string; name: string; templateId?: string } | null>(null);
  const [convertResult, setConvertResult] = useState<{ added: number; missing: string[]; hidden: { code: string; group: string }[] } | null>(null);
  useEffect(() => { try { const value = localStorage.getItem('practice-tab'); if (value === 'today' || value === 'bank' || value === 'company') setTab(value); } catch {} }, []);
  function changeTab(value: Tab) { setTab(value); setSelected(null); try { localStorage.setItem('practice-tab', value); } catch {} }
  const [modal, setModal] = useState<Modal | null>(null), [editor, setEditor] = useState<Editor | null>(null);
  const [exportScope, setExportScope] = useState<'current' | 'all'>('current'), [exportText, setExportText] = useState(''), [exportLoading, setExportLoading] = useState(false);
  const [exportSummary, setExportSummary] = useState<{ sets: number; items: number; attempts: number } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null), [attempts, setAttempts] = useState<Attempt[] | null>(null);
  const [source, setSource] = useState(''), [preview, setPreview] = useState<Preview | null>(null);
  const [setName, setSetName] = useState(''), [groupName, setGroupName] = useState(''), [goal, setGoal] = useState('');
  const [targetSetId, setTargetSetId] = useState('');
  const [shuffle, setShuffle] = useState(false);
  const [customSource, setCustomSource] = useState('');
  const [planPrefill, setPlanPrefill] = useState<PlanPrefill | null>(null), [interview, setInterview] = useState<PracticeInterview | undefined>(undefined);
  const openPlanner = (prefill: PlanPrefill | null = null) => { setPlanPrefill(prefill); openModal('plan'); };
  const [interviewCompany, setInterviewCompany] = useState<string | undefined>(undefined);
  const openInterview = (value?: PracticeInterview, company?: string) => { setInterview(value); setInterviewCompany(company); openModal('interview'); };
  const copyText = (text: string) => { void navigator.clipboard.writeText(text).then(() => setNotice('已复制。')).catch(() => setError('复制失败，请手动选择文本。')); };
  const [templateEditor, setTemplateEditor] = useState<{ id: string; name: string; create: boolean } | null>(null);
  useEffect(() => { try { setCustomSource(localStorage.getItem('practice-custom') ?? ''); } catch {} }, []);
  function changeCustomSource(value: string) { setCustomSource(value); try { localStorage.setItem('practice-custom', value); } catch {} }
  const [deep, setDeep] = useState(false);
  useEffect(() => { try { setDeep(localStorage.getItem('practice-deep') === '1'); } catch {} }, []);
  function changeDeep(value: boolean) { setDeep(value); try { localStorage.setItem('practice-deep', value ? '1' : '0'); } catch {} }
  useEffect(() => { try { setShuffle(localStorage.getItem('practice-shuffle') === '1'); } catch {} }, []);
  function changeShuffle(value: boolean) { setShuffle(value); try { localStorage.setItem('practice-shuffle', value ? '1' : '0'); } catch {} }
  const load = useCallback(async (setIds = selectedSets.current) => {
    const version = ++loadVersion.current;
    const next = await request<Dashboard>(`${endpoint}${setIds.length ? `?setIds=${setIds.map(encodeURIComponent).join(',')}` : ''}`);
    if (version !== loadVersion.current) return;
    selectedSets.current = next.setIds; dataRef.current = next; setData(next);
    try { localStorage.setItem('practice-sets', next.setIds.join(',')); } catch {}
    const key = next.setIds.join(',');
    const url = new URL(window.location.href);
    url.searchParams.delete('setId');
    if (key) url.searchParams.set('setIds', key); else url.searchParams.delete('setIds');
    window.history.replaceState(null, '', url);
    return next;
  }, []);
  useEffect(() => {
    const params = new URL(window.location.href).searchParams;
    let stored = ''; try { stored = localStorage.getItem('practice-sets') ?? ''; } catch {}
    selectedSets.current = (params.get('setIds') ?? params.get('setId') ?? stored).split(',').filter(Boolean);
    void load().catch(() => { selectedSets.current = []; return load(); }).catch(value => setError(value.message));
  }, [load]);
  useEffect(() => {
    if (!data) return;
    const refresh = () => { if (!lock.current && document.visibilityState === 'visible') void load().catch(value => setError(value.message)); };
    const timer = setTimeout(refresh, Math.max(100, nextStudyDayDelay()) + 100);
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh);
    return () => { clearTimeout(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [data, load]);
  const historyUrl = (id: string, variantId?: string) => `${endpoint}?itemId=${encodeURIComponent(id)}${variantId ? `&variantId=${encodeURIComponent(variantId)}` : ''}`;
  const detailVariant = useRef<string | undefined>(undefined);
  const loadHistory = useCallback(async (id: string) => {
    const result = await request<{ attempts: Attempt[] }>(historyUrl(id, detailVariant.current));
    setAttempts(result.attempts);
  }, []);
  const openVariant = detailId && detailCompany ? data?.companyItems.find(row => row.company_id === detailCompany && row.id === detailId)?.variant_id ?? undefined : undefined;
  detailVariant.current = openVariant;
  useEffect(() => {
    let active = true; setAttempts(null);
    if (detailId) void request<{ attempts: Attempt[] }>(historyUrl(detailId, openVariant))
      .then(result => { if (active) setAttempts(result.attempts); })
      .catch(value => { if (active) setError(value.message); });
    return () => { active = false; };
  }, [detailId, openVariant]);
  useEffect(() => {
    if (modal !== 'export') return;
    let active = true; setExportText(''); setExportSummary(null); setExportLoading(true); setError('');
    void request<PracticeExportSnapshot>(`${endpoint}?export=${exportScope}${exportScope === 'current' ? `&setIds=${(data?.setIds ?? []).map(encodeURIComponent).join(',')}` : ''}`)
      .then(snapshot => { if (active) { setExportText(exportMarkdown(snapshot, language === 'ja' ? 'ja' : 'zh-CN')); setExportSummary({ sets: snapshot.sets.length, items: snapshot.items.length, attempts: snapshot.attempts.length }); } })
      .catch(value => { if (active) setError(value.message); })
      .finally(() => { if (active) setExportLoading(false); });
    return () => { active = false; };
  }, [modal, exportScope, language, data?.setIds.join(',')]);

  async function mutate(body: Record<string, unknown>, options: { setIds?: string[]; close?: boolean; quiet?: boolean; result?: (value: Record<string, unknown>) => void } = {}) {
    if (lock.current) return false;
    lock.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const result = await request<{ id?: string }>(endpoint, body);
      options.result?.(result);
      const next = await load(options.setIds ?? (body.action === 'set' && !body.id && result.id ? [...selectedSets.current, result.id] : undefined));
      if (detailId) await loadHistory(detailId);
      if (options.close) { setEditor(null); setModal(null); }
      if (!options.quiet) setNotice('已保存。');
      return next ?? true;
    } catch (value) {
      setError(value instanceof Error ? value.message : '操作失败，请重试。');
      await load().catch(() => {});
      if (detailId) await loadHistory(detailId).catch(() => {});
      return false;
    } finally { lock.current = false; setBusy(false); }
  }
  async function saveTemplate() {
    if (!templateEditor) return;
    if (await mutate({ action: 'template', mode: templateEditor.create ? 'create' : 'rename', id: templateEditor.id, name: templateEditor.name,
      ...(templateEditor.create ? { source: customSource } : {}) }, { quiet: true })) setTemplateEditor(null);
  }
  const templateNameInput = templateEditor && <div className="flex min-w-0 items-center gap-1">
    <Input autoFocus className="min-w-0 flex-1" aria-label={t('模板名称')} placeholder={t('模板名称')} maxLength={100} value={templateEditor.name} disabled={busy}
      onChange={event => setTemplateEditor({ ...templateEditor, name: event.target.value })}
      onKeyDown={event => { if (event.key === 'Enter') { event.stopPropagation(); if (event.nativeEvent.isComposing || event.keyCode === 229) return; event.preventDefault(); if (templateEditor.name.trim() && (!templateEditor.create || customSource.trim())) void saveTemplate(); } }}/>
    <Button type="button" variant="ghost" className="h-11 shrink-0 px-2 text-xs" disabled={busy || !templateEditor.name.trim() || (templateEditor.create && !customSource.trim())} onClick={() => void saveTemplate()}>{t('保存')}</Button>
    <Button type="button" variant="ghost" className="h-11 shrink-0 px-2 text-xs" disabled={busy} onClick={() => setTemplateEditor(null)}>{t('取消')}</Button>
  </div>;
  const templates = data?.templates ?? [], archivedTemplates = templates.filter(template => template.archived);
  const activeGroups = data?.groups.filter(group => !group.archived) ?? [];
  const activeItems = data?.items.filter(item => !item.archived && activeGroups.some(group => group.id === item.group_id)) ?? [];
  // A company's own answer is practised apart from the shared one, so each answer counts once toward the goal.
  const practiced = new Set([...activeItems, ...(data?.companyItems ?? [])].filter(item => item.today_count > 0).map(item => `${item.id}|${variantOf(item) ?? ''}`)).size;
  // Import and management act on one set; default to the first selected one.
  const target = data?.sets.some(set => set.id === targetSetId) ? targetSetId : data?.setId ?? '';
  const targetPicker = data && data.sets.length > 1 && <label className="block space-y-2 text-sm"><span>{t('目标练习集')}</span><select className={`${selectStyle} w-full`} value={target} disabled={busy} onChange={event => { setTargetSetId(event.target.value); setPreview(null); }}>{data.sets.map(set => <option key={set.id} value={set.id}>{displayName(set.name, t)}</option>)}</select></label>;
  function toggleSet(id: string) {
    if (!data) return;
    const next = data.setIds.includes(id) ? data.setIds.filter(value => value !== id) : [...data.setIds, id];
    if (!next.length) return;
    setStatus('all'); setSearch(''); setCategoryId(''); setSelected(null);
    void load(next).catch(value => setError(value.message));
  }
  const contentItems = listItems(activeItems, activeGroups, true);
  const customPreview = parseCodeList(customSource, contentItems);
  const customInstructions = `${t('你现在帮我出刷题清单。请从下面的可用题目里挑 10 道（如果我另外说了题数或方向，按我说的来），按建议的练习顺序排列。\n只回复题号：放在一个代码块里，每行一个题号，不要题目文字、序号或任何说明，也不要编造清单里没有的题号。\n\n可用题目（题号 题目）：')}\n${contentItems.map(item => `${displayCode(item)} ${item.prompt.replace(/\s+/gu, ' ')}`).join('\n')}`;
  const listContent = deep ? contentItems : contentItems.filter(item => !isDeepDive(item.code));
  const listGroups = activeGroups.filter(group => listContent.some(item => item.group_id === group.id));
  const selectedCategory = listGroups.some(group => group.id === categoryId) ? categoryId : '';
  const categoryOption = (group: { id: string; name: string }) => <option key={group.id} value={group.id}>{displayName(group.name, t)}（{listContent.filter(item => item.group_id === group.id).length}）</option>;
  const visible = filterItems(listContent, selectedCategory, status, search);
  const picked = visible.filter(item => selected?.has(item.id));
  const detailItem: PracticeItem | undefined = detailCompany ? data?.companyItems.find(row => row.company_id === detailCompany && row.id === detailId) : data?.items.find(item => item.id === detailId);
  const aiInstructions = `${withSuggestedTypes(language === 'zh-CN' ? importInstructions : language === 'ja' ? importInstructionsJapanese : importInstructionsEnglish, t)}\n${t('列表编号支持 A01、S1-01 和深挖 SA01、sf3、SA01-2；深挖按第二个字母归类（SA 属于 A），S1-01 仍属于 S。未声明字母时优先匹配目标集的 A. 等前缀分类，否则按已有常规或深挖编号寻找唯一未归档分类；无法唯一确定会报行号错误。分类先精确匹配，否则去掉两侧开头的 X. 前缀后唯一同名则复用；有歧义请使用完整分类名。忽略表头：对应主干大类、深挖新编号。')}`;
  const parsed = useMemo(() => parseImport(source), [source]);
  const importErrors = preview?.errors ?? parsed.errors;
  function editItem(item?: PracticeItem, groupId = selectedCategory || activeGroups[0]?.id || '') {
    setError('');
    setEditor(item ? { id: item.id, groupId: item.group_id, prompt: item.prompt, outline: item.outline, code: item.code, question_type: item.question_type, script: item.script, reference_url: item.reference_url, sortOrder: item.sort_order, starred: !!item.starred, archived: !!item.archived, revision: item.revision }
      : { groupId, prompt: '', outline: '', code: '', question_type: '', script: '', reference_url: '', sortOrder: 0, starred: false, archived: false });
  }
  async function saveItem(item: PracticeItem, changes: ItemChanges) {
    while (lock.current) await new Promise(resolve => setTimeout(resolve, 25));
    if (isCompanyRow(item)) return saveCompanyRow(item, changes);
    const current = dataRef.current?.items.find(value => value.id === item.id) ?? item;
    return mutate(itemUpdateBody(item, current, changes), { quiet: true });
  }
  /** Outline and script of a company's own answer go to that answer; everything else belongs to the question itself. */
  async function saveCompanyRow(item: CompanyItem, changes: ItemChanges) {
    const current = dataRef.current?.companyItems.find(row => row.company_id === item.company_id && row.id === item.id) ?? item;
    const { outline, script, ...shared } = changes;
    const own: ItemChanges = item.variant_id ? { outline, script } : {};
    if (!item.variant_id) Object.assign(shared, outline === undefined ? {} : { outline }, script === undefined ? {} : { script });
    let next: Dashboard | boolean = true;
    if (item.variant_id && (outline !== undefined || script !== undefined)) {
      for (const field of ['outline', 'script'] as const) if (own[field] !== undefined && current[field] !== item[field]) throw new Error('此字段已在别处修改。请保留草稿或放弃后重新编辑。');
      next = await mutate({ action: 'variant', mode: 'save', variantId: item.variant_id, revision: current.variant_revision, ...own }, { quiet: true });
    }
    if (next && Object.keys(shared).length) {
      const base = { ...current, outline: current.shared_outline, script: current.shared_script };
      next = await mutate(itemUpdateBody(base, base, shared), { quiet: true });
    }
    return next && typeof next === 'object' ? { items: next.companyItems.filter(row => row.company_id === item.company_id) } : next;
  }
  async function quickRate(item: PracticeItem, rating: Rating, detail = false) {
    if (lock.current) return;
    const day = studyDay(), key = `${item.id}|${variantOf(item) ?? ''}`, old = visits.current.get(key);
    const visit = old && old.day === day && old.detail === detail && (detail || old.until > Date.now()) ? old : { id: crypto.randomUUID(), day, until: Infinity, detail };
    visits.current.set(key, visit);
    if (!await mutate({ action: 'practice', itemId: item.id, variantId: variantOf(item), revision: item.revision, day, id: visit.id, rating }, { quiet: true })) return;
    visit.until = Date.now() + 8000;
    if (!detail) { for (const [id, value] of visits.current) if (id !== key && !value.detail) visits.current.delete(id); }
    setToast({ itemId: item.id, id: visit.id, rating }); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 8000);
  }
  async function undoQuick() {
    if (!toast || lock.current) return;
    const item = dataRef.current?.items.find(item => item.id === toast.itemId) ?? dataRef.current?.companyItems.find(item => item.id === toast.itemId); if (!item) return;
    if (await mutate({ action: 'attempt', itemId: item.id, attemptId: toast.id, revision: item.revision, deleted: 1 }, { quiet: true })) { for (const key of visits.current.keys()) if (key.startsWith(`${item.id}|`)) visits.current.delete(key); setToast(null); }
  }
  // A company row shows the company's outline, so it stars through the bulk action and never rewrites the question's own answer.
  const star = (item: PracticeItem) => { void mutate(isCompanyRow(item) ? { action: 'bulk', items: [{ id: item.id, revision: item.revision }], starred: !item.starred } : { ...itemBody(item), starred: !item.starred }, { quiet: true }); };
  function openRow(id: string) {
    if (!selected) { visits.current.delete(`${id}|`); setError(''); setDetailCompany(null); setDetailId(id); return; }
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  }
  async function bulk(changes: Record<string, boolean>) {
    if (await mutate({ action: 'bulk', items: picked.map(item => ({ id: item.id, revision: item.revision })), ...changes })) setSelected(new Set());
  }
  function startSession(items: PracticeItem[], custom = false, company?: string) {
    if (!items.length) return;
    setError(''); setNotice(''); setDetailId(null); setDetailCompany(null); setModal(null); setSession({ key: Date.now(), queue: practiceQueue(items, custom ? false : shuffle), custom, companyId: company });
  }
  function openCompanyRow(row: CompanyItem) { visits.current.delete(`${row.id}|${row.variant_id ?? ''}`); setError(''); setDetailCompany(row.company_id); setDetailId(row.id); }
  async function saveCompanyForm() {
    if (!companyForm) return;
    if (companyForm.templateId) {
      const done = await mutate({ action: 'convert_template', templateId: companyForm.templateId, name: companyForm.name, companyId: crypto.randomUUID() },
        { quiet: true, result: value => { setConvertResult(value as typeof convertResult); setCompanyId(String(value.companyId)); } });
      if (done) setCompanyForm(null);
      return;
    }
    const id = companyForm.id ?? crypto.randomUUID();
    if (await mutate({ action: 'company', mode: companyForm.id ? 'update' : 'create', id, name: companyForm.name }, { quiet: true })) { setCompanyForm(null); setModal(null); setCompanyId(id); }
  }
  async function runImport(isPreview: boolean) {
    if (lock.current || !data) return;
    lock.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const result = await request<Preview>(endpoint, { action: 'import', setId: target, source, preview: isPreview });
      if (isPreview || result.errors.length) { setPreview(result); return; }
      await load(); setModal(null); setSource(''); setPreview(null);
      setNotice(t('导入完成：新增 {0} 道，更新 {1} 道，未变 {2} 道。', result.added, result.updated, result.unchanged));
    } catch (value) { setError(value instanceof Error ? value.message : '操作失败，请重试。'); setPreview(null); }
    finally { lock.current = false; setBusy(false); }
  }
  function openModal(next: Modal) {
    setError(''); setNotice(''); setSetName(''); setPreview(null);
    if (next === 'goal') setGoal(String(data?.dailyGoal ?? ''));
    setModal(next);
  }
  const dialog = (title: string, onClose: () => void, children: React.ReactNode, pending = false) => <Dialog title={title} closeLabel={t('关闭')} onClose={() => { if (!busy || pending) onClose(); }}>{error && <p role="alert" className="rounded-md border border-destructive/30 p-3 text-sm text-destructive">{t(error)}</p>}{notice === '已复制。' && <p role="status" className="text-sm text-muted-foreground">{t(notice)}</p>}{children}</Dialog>;
  function downloadExport() {
    const url = URL.createObjectURL(new Blob(['﻿', exportText], { type: 'text/markdown;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `weave-practice-${exportScope}-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const openCompany = companyId ? data?.companies.find(company => company.id === companyId) : undefined;
  const setLabel = data?.sets.filter(set => data.setIds.includes(set.id)).map(set => displayName(set.name, t)) ?? [];
  const goalMet = !!data && practiced >= data.dailyGoal;
  const menuItems: [Modal, string, typeof Import][] = [['import', '导入', Import], ['imports', '导入记录', History], ['export', '导出', Download], ['manage', '管理分类与题库', Settings2], ['goal', '每日目标', Target]];

  const quickToast = toast && <div role="status" className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-md border bg-background px-4 py-2 text-xs shadow-md">{t('已记录 {0} · {1}', displayCode(data?.items.find(item => item.id === toast.itemId) ?? { code: '', question_number: 0 }), t(ratingLabels[toast.rating]))}<Button variant="ghost" className="h-8 px-2 text-xs" disabled={busy} onClick={() => void undoQuick()}>{t('撤销')}</Button></div>;
  return <section className="mx-auto w-full max-w-5xl space-y-3 p-4 pb-24 sm:p-6 sm:pb-24">
    <h1 className="sr-only">{t('练习清单')}</h1>
    {data && data.sets.length > 0 && <>
      <header className="flex flex-wrap items-center gap-2">
        <DropdownMenu label={t('选择练习集（可多选）')} align="start" className="min-w-0" triggerClassName="max-w-full" disabled={busy} trigger={<><span className="truncate">{setLabel.length > 1 ? t('{0} 等 {1} 个题库', setLabel[0], setLabel.length) : setLabel[0]}</span><ChevronDown size={14} className="shrink-0"/></>}>
          {() => data.sets.map(set => { const on = data.setIds.includes(set.id); return <label key={set.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-sm px-3 text-sm hover:bg-accent"><Checkbox checked={on} disabled={busy || (on && data.setIds.length === 1)} onChange={() => toggleSet(set.id)}/><span className="min-w-0 break-words">{displayName(set.name, t)}</span></label>; })}
        </DropdownMenu>
        <span title={t('学习日 {0} · 日本时间 04:00 更新', data.day)} className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium tabular-nums ${goalMet ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'text-muted-foreground'}`}>{t('今日目标 {0}/{1}', practiced, data.dailyGoal)}</span>
        <div className="ml-auto flex shrink-0 gap-2">
          <Button variant="outline" className="h-11 px-3" aria-label={t('新增题目')} disabled={busy || !activeGroups.length} onClick={() => editItem()}><Plus size={16}/><span className="hidden sm:inline">{t('新增题目')}</span></Button>
          <DropdownMenu label={t('更多')} disabled={busy} trigger={<Ellipsis size={18}/>}>{close => <>
            {menuItems.map(([key, label, Icon]) => <DropdownMenuItem key={key} onClick={() => { close(); openModal(key); }}><Icon size={15}/>{t(label)}</DropdownMenuItem>)}
            <DropdownMenuItem onClick={() => { close(); setSelected(selected ? null : new Set()); }}><ListChecks size={15}/>{t(selected ? '退出批量管理' : '批量管理')}</DropdownMenuItem>
          </>}</DropdownMenu>
        </div>
      </header>
      {/* Underline tabs (DESIGN.md): one place per job, so the bank list no longer carries the day's plan or the companies. */}
      <div role="tablist" aria-label={t('练习视图')} className="flex overflow-x-auto border-b">{tabs.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key}
        className={`-mb-px min-h-11 shrink-0 border-b-2 px-4 text-sm ${tab === key ? 'border-foreground font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
        onClick={() => changeTab(key)}>{t(label)}</button>)}</div>
      {tab === 'bank' && <><div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Input className="h-11 w-full min-w-0 sm:w-44" aria-label={t('搜索编号、题目或要点')} placeholder={t('搜索')} value={search} onChange={event => setSearch(event.target.value)}/>
          <select aria-label={t('筛选大分类')} className={`${selectStyle} w-full min-w-0 sm:w-48`} value={selectedCategory} onChange={event => setCategoryId(event.target.value)}>
            <option value="">{t('全部分类')}</option>
            {data.setIds.length > 1
              ? data.sets.filter(set => data.setIds.includes(set.id)).map(set => <optgroup key={set.id} label={displayName(set.name, t)}>{listGroups.filter(group => group.set_id === set.id).map(categoryOption)}</optgroup>)
              : listGroups.map(categoryOption)}
          </select>
          <select aria-label={t('筛选')} className={selectStyle} value={status} onChange={event => setStatus(event.target.value as StatusFilter)}><option value="all">{t('全部')}</option><option value="starred">{t('星标')}</option><option value="unfinished">{t('未满级')}</option></select>
          {activeItems.some(item => isDeepDive(item.code)) && <label className="flex h-11 cursor-pointer items-center gap-2 text-xs"><Switch checked={deep} aria-label={t('深挖')} onClick={() => changeDeep(!deep)}/><span>{t('深挖')}</span></label>}
          <Button variant="outline" className="ml-auto h-11" disabled={busy || !contentItems.length} onClick={() => openModal('custom')}>{t('自定义')}</Button>
          <Button className="h-11" data-tour="start" disabled={busy || !visible.length} onClick={() => startSession(visible)}><Play size={15}/>{t('开始练习')}</Button>
        </div>
      </div>
      {selected && <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-2 text-sm"><span className="px-2">{t('已选 {0} 题', picked.length)}</span><Button variant="ghost" onClick={() => setSelected(new Set(picked.length === visible.length ? [] : visible.map(item => item.id)))}>{t(picked.length === visible.length && picked.length ? '取消全选' : '全选')}</Button><Button variant="outline" disabled={busy || !picked.length} onClick={() => void bulk({ starred: true })}>{t('加星标')}</Button><Button variant="outline" disabled={busy || !picked.length} onClick={() => void bulk({ starred: false })}>{t('取消星标')}</Button><Button variant="outline" disabled={busy || !picked.length} onClick={() => { if (window.confirm(t('归档所选题目？练习历史会保留。'))) void bulk({ archived: true }); }}>{t('归档')}</Button><Button className="ml-auto" onClick={() => setSelected(null)}>{t('完成')}</Button></div>}
      </>}
    </>}
    {data && data.sets.length > 0 && activeItems.length > 0 && tab === 'today' && <TodayPanel data={data} items={contentItems} groups={activeGroups} busy={busy} onStart={(list, company) => startSession(list, true, company)}
      onMutate={body => mutate(body, { quiet: true })} onPlan={() => openPlanner()} onInterview={openInterview} onCopy={copyText}/>}
    {error && !session && <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{t(error)}</div>}
    {notice && !session && <p role="status" className="text-xs text-muted-foreground">{t(notice)}</p>}
    {!data ? <Card><CardContent className="space-y-3 p-5 !pt-5"><p>{t('加载中…')}</p>{error && <Button variant="outline" onClick={() => void load().then(() => setError('')).catch(value => setError(value.message))}>{t('重试')}</Button>}</CardContent></Card> : !data.sets.length ?
      <Card><CardContent className="space-y-4 p-6 !pt-6"><h2 className="font-semibold">{t('创建第一个练习集')}</h2><p className="text-sm text-muted-foreground">{t('分类、题目和关键词提示都可以自由编辑。')}</p><form className="flex gap-2" onSubmit={async event => { event.preventDefault(); await mutate({ action: 'set', name: setName }); }}><Input className="min-w-0 flex-1" aria-label={t('练习集名称')} placeholder={t('练习集名称')} value={setName} maxLength={100} onChange={event => setSetName(event.target.value)} required/><Button disabled={busy}>{t('创建')}</Button></form></CardContent></Card> :
      !activeItems.length ? <div className="space-y-3 rounded-lg border p-6 text-center"><p className="text-sm text-muted-foreground">{t('还没有题目，导入内容即可开始。')}</p><Button onClick={() => openModal('import')}><Import size={15}/>{t('导入')}</Button></div> :
      tab === 'today' ? null : tab === 'company' ? (openCompany ? <CompanyDetail data={data} company={openCompany} busy={busy} onBack={() => setCompanyId(null)} onMutate={body => mutate(body, { quiet: true })}
        onStart={rows => startSession(rows, true, openCompany.id)} onOpenRow={openCompanyRow} onAdd={() => openModal('add-questions')} onInterview={value => openInterview(value, openCompany.id)}
        onRename={() => { setCompanyForm({ id: openCompany.id, name: openCompany.name }); openModal('company'); }}/>
        : <CompanyList data={data} busy={busy} onOpen={setCompanyId} onCreate={() => { setCompanyForm({ name: '' }); openModal('company'); }}
          onConvert={templateId => { setConvertResult(null); setCompanyForm({ name: templates.find(template => template.id === templateId)?.name ?? '', templateId }); openModal('company'); }}/>) :
      !visible.length ? <p className="py-8 text-center text-sm text-muted-foreground">{t('没有符合条件的题目。')}</p> :
      <PracticeList searching={!!search.trim()} onRate={(item, rating) => void quickRate(item, rating)} items={visible} groups={activeGroups} busy={busy} selected={selected} onOpen={openRow} onStar={star}/>}

    {/* Overlays share one wrapper so the page spacing rules never move them. */}
    <div>
    {session && data && <FocusMode key={session.key} initialQueue={session.queue} items={session.companyId ? data.companyItems.filter(row => row.company_id === session.companyId) : contentItems} groups={activeGroups}
      company={session.companyId ? data.companies.find(company => company.id === session.companyId)?.name : undefined} day={data.day} custom={session.custom} shuffle={shuffle} busy={busy} error={error}
      onShuffle={changeShuffle} onSave={body => mutate(body, { quiet: true })} onStar={star} onEditSave={saveItem} strategy={strategy} onStrategy={setStrategy} onExit={() => { setSession(null); setError(''); }} onSchedule={prefill => { setSession(null); openPlanner(prefill); }}/>}
    {!session && <StrategyDrawer open={strategy} onOpenChange={setStrategy}/>}

    {modal === 'custom' && dialog(t('自定义练习'), () => setModal(null), <>
      <div className="space-y-2 text-sm"><div className="flex items-center justify-between gap-2"><label htmlFor="practice-custom-source">{t('粘贴题目编号，每行一个')}</label><Button variant="ghost" size="icon" className="h-11 w-11" disabled={!contentItems.length} aria-label={t('复制出题 Prompt')} title={t('复制出题 Prompt')} onClick={() => { void navigator.clipboard.writeText(customInstructions).then(() => setNotice('已复制。')).catch(() => setError('复制失败，请手动选择文本。')); }}><Copy size={16}/></Button></div><Textarea id="practice-custom-source" className="min-h-40 font-mono text-sm" value={customSource} onChange={event => changeCustomSource(event.target.value)} placeholder={'E01\nSA01\nQ0012'}/></div>
      <div className="space-y-1">
        {templateEditor?.create ? templateNameInput : <Button type="button" variant="ghost" className="h-11 px-2 text-xs" disabled={busy || !customSource.trim()} onClick={() => setTemplateEditor({ id: crypto.randomUUID(), name: '', create: true })}>{t('存为模板')}</Button>}
        {templates.filter(template => !template.archived).map(template => <div key={template.id} className="min-w-0">
          {templateEditor?.id === template.id ? templateNameInput : <div className="flex min-w-0 items-center gap-1">
            <Button type="button" variant="ghost" className="h-auto min-h-11 min-w-0 flex-1 !justify-start px-2 text-left text-sm" disabled={busy} onClick={() => changeCustomSource(displayCodeList(template.source, contentItems))}><span className="min-w-0 truncate">{template.name}</span></Button>
            <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" disabled={busy} aria-label={t('改名模板：{0}', template.name)} title={t('改名')} onClick={() => setTemplateEditor({ id: template.id, name: template.name, create: false })}><Pencil size={14}/></Button>
            <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" disabled={busy} aria-label={t('归档模板：{0}', template.name)} title={t('归档')} onClick={() => void mutate({ action: 'template', mode: 'archive', id: template.id }, { quiet: true })}><Archive size={14}/></Button>
          </div>}
        </div>)}
        {archivedTemplates.length > 0 && <details className="text-sm"><summary className="min-h-11 cursor-pointer py-3 text-xs text-muted-foreground">{t('已归档模板（{0}）', archivedTemplates.length)}</summary>
          {archivedTemplates.map(template => <div key={template.id} className="flex min-w-0 items-center gap-2 px-2"><span className="min-w-0 flex-1 truncate">{template.name}</span><Button type="button" variant="ghost" className="h-11 shrink-0 px-2 text-xs" disabled={busy} aria-label={t('恢复模板：{0}', template.name)} onClick={() => void mutate({ action: 'template', mode: 'restore', id: template.id }, { quiet: true })}>{t('恢复')}</Button></div>)}
        </details>}
      </div>
      <p role="status" className="text-sm">{t('识别到 {0} 道题', customPreview.matched.length)}</p>
      {customPreview.matched.length > 0 && <ol className="max-h-56 list-decimal space-y-1 overflow-y-auto pl-6 text-sm">{customPreview.matched.map(item => <li key={item.id} className="break-words"><span className="font-mono text-muted-foreground">{displayCode(item)}</span> {item.prompt}</li>)}</ol>}
      {customPreview.unmatched.length > 0 && <div role="alert" className="text-sm text-destructive"><p>{t('未识别的行：')}</p><ul className="max-h-32 space-y-1 overflow-y-auto">{customPreview.unmatched.map((line, index) => <li key={index} className="break-words">{line}</li>)}</ul></div>}
      <div className="flex flex-wrap justify-end gap-2"><Button disabled={busy || !customPreview.matched.length} onClick={() => startSession(customPreview.matched, true)}><Play size={15}/>{t('开始练习')}</Button></div>
    </>)}

    {modal === 'plan' && data && dialog(t('复习规划'), () => setModal(null), <PlannerContent data={data} items={contentItems} groups={activeGroups} busy={busy} prefill={planPrefill}
      onMutate={body => mutate(body, { quiet: true })} onCopy={copyText}/>)}

    {modal === 'interview' && data && dialog(t(interview ? '编辑面试' : '添加面试'), () => setModal(null), <InterviewForm key={interview?.id ?? 'new'} interview={interview} companies={data.companies} presetCompany={data.companies.find(company => company.id === interviewCompany)?.name} busy={busy}
      onMutate={body => mutate(body, { quiet: true })} onDone={() => setModal(null)}/>)}

    {modal === 'company' && data && dialog(t(convertResult ? '已转成企业清单' : companyForm?.templateId ? '把模板转成企业清单' : companyForm?.id ? '重命名企业' : '新建企业'), () => { setModal(null); setCompanyForm(null); setConvertResult(null); }, convertResult ? <>
      <p className="text-sm">{t('加入了 {0} 道题，原来的回答和进度都保留。模板已归档，需要时可以在「自定义」里恢复。', convertResult.added)}</p>
      {convertResult.hidden.length > 0 && <p className="text-sm text-muted-foreground">{t('其中这些题在已归档的分类里，分类保持归档，只在这家公司的清单里显示：{0}', convertResult.hidden.map(entry => `${entry.code}（${entry.group}）`).join('、'))}</p>}
      {convertResult.missing.length > 0 && <p role="alert" className="text-sm text-destructive">{t('没找到这些题号：{0}', convertResult.missing.join('、'))}</p>}
      <div className="flex justify-end"><Button onClick={() => { setModal(null); setConvertResult(null); }}>{t('好的')}</Button></div>
    </> : companyForm && <form className="space-y-4" onSubmit={event => { event.preventDefault(); void saveCompanyForm(); }}>
      <label className="block space-y-2 text-sm"><span>{t('企业名称')}</span><Input autoFocus required maxLength={100} value={companyForm.name} onChange={event => setCompanyForm({ ...companyForm, name: event.target.value })}/></label>
      {companyForm.templateId && <p className="text-xs text-muted-foreground">{t('模板里的题会按原来的题号加入清单，用的是原来的回答；已归档分类里的题也会加入，但分类本身不会恢复。')}</p>}
      <div className="flex justify-end"><Button disabled={busy || !companyForm.name.trim()}>{t(companyForm.templateId ? '转换' : '保存')}</Button></div>
    </form>)}

    {modal === 'add-questions' && data && openCompany && dialog(t('添加题目：{0}', openCompany.name), () => setModal(null), <AddQuestions company={openCompany} endpoint={endpoint} setIds={data.sets.map(set => set.id)}
      companySetId={data.companySetId} inList={new Set(data.companyItems.filter(row => row.company_id === openCompany.id).map(row => row.id))} busy={busy}
      onMutate={body => mutate(body, { quiet: true })} onDone={() => setModal(null)}/>)}

    {modal === 'export' && dialog(t('导出题库与练习数据'), () => setModal(null), <>
      <label className="block space-y-2 text-sm"><span>{t('导出范围')}</span><select className={`${selectStyle} w-full`} value={exportScope} onChange={event => setExportScope(event.target.value as 'current' | 'all')}><option value="current">{t('所选题库（含归档与全部历史）')}</option><option value="all">{t('全部题库（含归档与全部历史）')}</option></select></label>
      <p className="text-xs leading-5 text-muted-foreground">{t('固定编号便于 AI 对应题目。导出包含要点、统计、逐次评级与备注，以及已删除记录的标记。')}</p>
      {exportSummary && <p className="text-sm">{t('已汇总 {0} 个题库、{1} 道题、{2} 条记录。', exportSummary.sets, exportSummary.items, exportSummary.attempts)}</p>}
      <label className="block space-y-2 text-sm"><span>{t('可复制的 Markdown 文本')}</span><Textarea readOnly className="h-[42dvh] min-h-48 font-mono text-xs" value={exportText} placeholder={exportLoading ? t('正在汇总数据…') : ''}/></label>
      <p className="text-xs text-muted-foreground">{t('本文件供阅读和 AI 整理使用，不能直接导入以恢复全部历史。')}</p>
      <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={exportLoading || !exportText} onClick={() => { void navigator.clipboard.writeText(exportText).then(() => setNotice('已复制。')).catch(() => setError('复制失败，请手动选择文本。')); }}>{t('复制全部')}</Button><Button disabled={exportLoading || !exportText} onClick={downloadExport}><Download size={15}/>{t('下载 Markdown')}</Button></div>
    </>)}

    {modal === 'import' && data && dialog(t('导入练习内容'), () => setModal(null), <>
      <p className="text-sm text-muted-foreground">{t('按 ID、题号、code 或同分类同题目匹配：已有题目只更新内容，练习记录保留；其余新增。')}</p>{targetPicker}
      <details className="rounded-md border p-3"><summary className="cursor-pointer text-sm font-medium">{t('导入规则 / 给 AI 的整理指令')}</summary><pre className="mt-3 whitespace-pre-wrap break-words text-xs leading-6">{aiInstructions}</pre><Button className="mt-3" variant="outline" onClick={() => { void navigator.clipboard.writeText(aiInstructions).then(() => setNotice('已复制。')).catch(() => setError('复制失败，请手动选择文本。')); }}>{t('复制指令')}</Button></details>
      <label className="block space-y-2 text-sm"><span>{t('粘贴导入文本（Markdown、JSON 或列表）')}</span><Textarea className="min-h-64 font-mono text-sm" disabled={busy} value={source} onChange={event => { setSource(event.target.value); setPreview(null); }} placeholder={'# …\nQ: …\nA:\n…'}/></label>
      {source.trim() && <p className="text-sm">{t('识别到 {0} 个分类、{1} 道题。', parsed.groups.length, parsed.count)}</p>}
      {importErrors.length > 0 && source.trim() && <ul role="alert" className="space-y-1 text-sm text-destructive">{importErrors.map((error, index) => <li key={index}>{t(source.trim().replace(/^```\w*\s*/u, '').match(/^[[{]/u) ? '第 {0} 项：{1}' : '第 {0} 行：{1}', error.line, t(error.message))}</li>)}</ul>}
      {preview && !preview.errors.length && <><p className="text-sm font-medium">{t('预计新增 {0} 道，更新 {1} 道，未变 {2} 道。', preview.added, preview.updated, preview.unchanged)}</p>{preview.changes.length > 0 && <div className="max-h-72 overflow-y-auto"><ChangeList changes={preview.changes}/></div>}</>}
      <div className="flex flex-wrap justify-end gap-2"><Button variant={preview ? 'outline' : 'default'} disabled={busy || !source.trim() || !!parsed.errors.length} onClick={() => void runImport(true)}>{t('预览改动')}</Button>{preview && <Button disabled={busy || !!preview.errors.length || !preview.changes.length} onClick={() => void runImport(false)}><Import size={15}/>{busy ? t('保存中…') : t('确认导入')}</Button>}</div>
    </>)}

    {modal === 'imports' && dialog(t('导入记录'), () => setModal(null), <ImportHistory endpoint={endpoint}/>)}

    {modal === 'goal' && dialog(t('每日目标'), () => setModal(null), <form className="space-y-4" onSubmit={event => { event.preventDefault(); void mutate({ action: 'goal', goal: Number(goal) }, { close: true }); }}><label className="block space-y-2 text-sm"><span>{t('每天练习的题数')}</span><Input type="number" min={1} max={500} step={1} required value={goal} onChange={event => setGoal(event.target.value)}/></label><div className="flex justify-end"><Button disabled={busy}>{busy ? t('保存中…') : t('保存')}</Button></div></form>)}

    {detailItem && !editor && !session && dialog(t('练习详情'), async () => { if (await detailEditing.flush()) { setDetailId(null); setDetailCompany(null); } }, <DetailContent key={`${detailItem.id}|${variantOf(detailItem) ?? ''}`} item={detailItem} attempts={attempts} busy={busy} fieldEditor={detailEditing}
      companyLabel={isCompanyRow(detailItem) ? t(detailItem.variant_id ? '{0} 版回答' : '{0} 清单 · 通用回答', data?.companies.find(company => company.id === detailItem.company_id)?.name ?? '') : undefined}
      extra={isCompanyRow(detailItem) ? <SharedAnswer row={detailItem}/> : undefined}
      canPractice={isCompanyRow(detailItem) || contentItems.some(item => item.id === detailItem.id)} onStar={star} groups={activeGroups} sets={data?.sets} onRate={rating => void quickRate(detailItem, rating, true)} onPractice={async () => { if (await detailEditing.flush()) startSession([detailItem], false, isCompanyRow(detailItem) ? detailItem.company_id : undefined); }}
      footer={toast?.itemId === detailItem.id ? quickToast : null} onChange={(attemptId, changes) => void mutate({ action: 'attempt', itemId: detailItem.id, attemptId, revision: detailItem.revision, ...changes }, { quiet: true })}/>, true)}

    {editor && data && dialog(t(editor.id ? '编辑题目' : '新增题目'), () => setEditor(null), <form className="space-y-4" onSubmit={event => { event.preventDefault(); void mutate({ action: 'item', ...editor }, { close: true }); }}>
      <label className="block space-y-2 text-sm"><span>{t('大分类')}</span><select required className={`${selectStyle} w-full`} value={editor.groupId} onChange={event => setEditor({ ...editor, groupId: event.target.value })}>{data && data.setIds.length > 1
        ? data.sets.filter(set => data.setIds.includes(set.id)).map(set => <optgroup key={set.id} label={displayName(set.name, t)}>{activeGroups.filter(group => group.set_id === set.id).map(group => <option key={group.id} value={group.id}>{displayName(group.name, t)}</option>)}</optgroup>)
        : activeGroups.map(group => <option key={group.id} value={group.id}>{displayName(group.name, t)}</option>)}</select></label>
      <label className="block space-y-2 text-sm"><span>{t('题目')}</span><Textarea required maxLength={4000} value={editor.prompt} onChange={event => setEditor({ ...editor, prompt: event.target.value })}/></label>
      <label className="block space-y-2 text-sm"><span>{t('题目编号')}</span><Input maxLength={40} placeholder="A01" value={editor.code} onChange={event => setEditor({ ...editor, code: event.target.value })}/></label>
      <label className="block space-y-2 text-sm"><span>{t('题目分类')}</span><TypeInput value={editor.question_type} onChange={value => setEditor({ ...editor, question_type: value })}/></label>
      <label className="block space-y-2 text-sm"><span>{t('关键词提示（可选）')}</span><Textarea className="min-h-40" maxLength={200000} value={editor.outline} onChange={event => setEditor({ ...editor, outline: event.target.value })}/></label>
      <label className="block space-y-2 text-sm"><span>{t('参考稿（可选）')}</span><Textarea className="min-h-32" maxLength={MAX_SCRIPT} value={editor.script} onChange={event => setEditor({ ...editor, script: event.target.value })}/></label>
      <label className="block space-y-2 text-sm"><span>{t('参考链接（可选）')}</span><Input type="url" maxLength={2000} placeholder="https://" value={editor.reference_url} onChange={event => setEditor({ ...editor, reference_url: event.target.value })}/></label>
      {editor.id && <label className="block space-y-2 text-sm"><span>{t('排序（数字越小越靠前）')}</span><Input type="number" min={0} step={1} required value={editor.sortOrder} onChange={event => setEditor({ ...editor, sortOrder: Number(event.target.value) })}/></label>}
      <div className="flex justify-end"><Button disabled={busy}>{busy ? t('保存中…') : t('保存')}</Button></div>
    </form>)}

    {modal === 'manage' && data && dialog(t('管理练习内容'), () => setModal(null), <>
      <form className="space-y-2" onSubmit={async event => { event.preventDefault(); if (await mutate({ action: 'set', name: setName })) setSetName(''); }}><label htmlFor="new-practice-set" className="text-sm font-medium">{t('新增练习集')}</label><div className="flex gap-2"><Input id="new-practice-set" value={setName} required maxLength={100} onChange={event => setSetName(event.target.value)}/><Button className="shrink-0 whitespace-nowrap" disabled={busy}><Plus size={16}/>{t('创建')}</Button></div></form>
      {data.setId && <>
        {targetPicker}<NameForm key={target} label={t('重命名所选练习集')} initial={data.sets.find(set => set.id === target)?.name ?? ''} busy={busy} onSave={name => void mutate({ action: 'set', id: target, name })}/>
        <form className="space-y-2 border-t pt-4" onSubmit={async event => { event.preventDefault(); if (await mutate({ action: 'group', setId: target, name: groupName })) setGroupName(''); }}><label htmlFor="new-practice-group" className="text-sm font-medium">{t('新增大分类')}</label><div className="flex gap-2"><Input id="new-practice-group" required maxLength={100} value={groupName} onChange={event => setGroupName(event.target.value)}/><Button className="shrink-0 whitespace-nowrap" disabled={busy}><Plus size={16}/>{t('创建')}</Button></div></form>
        {data.groups.map(group => <GroupEditor key={`${group.id}-${group.name}-${group.sort_order}-${group.archived}`} group={group} busy={busy} onSave={changes => void mutate({ action: 'group', id: group.id, name: group.name, archived: !!group.archived, ...changes })}/>)}
        <details className="rounded-md border p-3"><summary className="cursor-pointer text-sm font-medium">{t('题目管理（含归档）')}</summary><div className="mt-3 divide-y">{data.items.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="min-w-0 flex-1"><p className="whitespace-pre-wrap break-words text-sm">{item.prompt}</p><p className="text-xs text-muted-foreground">{data.groups.find(group => group.id === item.group_id)?.name} · {item.archived ? t('已归档') : t('使用中')}</p></div><div className="flex gap-1"><Button variant="ghost" className="min-h-11" disabled={busy || !!data.groups.find(group => group.id === item.group_id)?.archived} onClick={() => { setModal(null); editItem(item); }}>{t('编辑')}</Button><Button variant="outline" className="min-h-11" disabled={busy || !!data.groups.find(group => group.id === item.group_id)?.archived} onClick={() => { if (item.archived || window.confirm(t('归档题目？练习历史会保留。'))) void mutate({ ...itemBody(item), archived: !item.archived }); }}>{t(item.archived ? '恢复' : '归档')}</Button></div></div>)}</div></details>
      </>}
    </>)}
    </div>
  {!detailItem && quickToast}
  </section>;
}

function NameForm({ label, initial, busy, onSave }: { label: string; initial: string; busy: boolean; onSave: (name: string) => void }) {
  const { t } = useLanguage(); const [name, setName] = useState(initial);
  return <form className="space-y-2" onSubmit={event => { event.preventDefault(); onSave(name); }}><label className="block space-y-2 text-sm"><span>{label}</span><Input value={name} required maxLength={100} onChange={event => setName(event.target.value)}/></label><Button variant="outline" disabled={busy || name === initial}>{t('保存名称')}</Button></form>;
}
function GroupEditor({ group, busy, onSave }: { group: PracticeGroup; busy: boolean; onSave: (changes: Record<string, unknown>) => void }) {
  const { t } = useLanguage(); const [name, setName] = useState(group.name), [sortOrder, setSortOrder] = useState(group.sort_order);
  return <form className="space-y-3 rounded-md border p-3" onSubmit={event => { event.preventDefault(); onSave({ name, sortOrder }); }}><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">{displayName(group.name, t)} {group.archived ? `· ${t('已归档')}` : ''}</p><Button type="button" variant="ghost" disabled={busy} onClick={() => { if (group.archived || window.confirm(t('归档分类？题目和历史会保留。'))) onSave({ archived: !group.archived }); }}>{t(group.archived ? '恢复' : '归档')}</Button></div><div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2"><label className="space-y-1 text-sm"><span>{t('分类名称')}</span><Input required maxLength={100} value={name} onChange={event => setName(event.target.value)}/></label><label className="space-y-1 text-sm"><span>{t('排序')}</span><Input type="number" min={0} step={1} required value={sortOrder} onChange={event => setSortOrder(Number(event.target.value))}/></label></div><Button variant="outline" disabled={busy || name === group.name && sortOrder === group.sort_order}>{t('保存')}</Button></form>;
}
const importInstructionsEnglish = `Convert the supplied material to Weave import text. Output only this format:
# Category name
Q: Question
ID: Q0001
CODE: A01
TYPE: 经历行动型
URL: https://example.com/doc
A:
The complete answer outline. Preserve paragraphs, blank lines and lists.
S:
The complete reference script.

Use ASCII markers: # plus a space for each category and Q: for each question. Questions may span multiple lines.
ID:, CODE:, TYPE: and URL: are optional single lines placed before A: and S:. Use ID: only to update an existing question, with its fixed code or UUID; never invent one.
A: (outline) and S: (script) are optional and each stands on its own line, with S: after A:.
When updating, omitted or empty fields keep their stored value.
If a content line begins with #, Q:, A:, S:, ID:, CODE:, TYPE:, URL:, or three backticks, prefix it with a backslash; importing removes the backslash.
TYPE: is a question type separate from the category (40 characters max). Suggested values: 经历行动型, 判断选择型, 质询压力型, 观点假设型; free text is allowed. JSON uses question_type. Plain lists are also accepted: code, question, type ending in 型, then hints until the next code or category; four tab-separated columns work too. Declare letter categories with A. Example category.
Do not add other fields, explanations, or invented personal facts.`;

// Japanese version of the same rules. Field markers and the suggested type values stay as stored, so imports parse the same way.
const importInstructionsJapanese = `以下の資料を Weave のインポート形式に整理してください。出力はこの形式のテキストだけにしてください：
# カテゴリ名
Q: 質問
ID: Q0001
CODE: A01
TYPE: 经历行动型
URL: https://example.com/doc
A:
回答の要点をまとめてここに書きます。段落、空行、箇条書きはそのまま残してください。
S:
回答例（話す原稿）をまとめてここに書きます。

区切りには半角記号を使います。カテゴリごとに「#」と半角スペース、質問ごとに「Q:」を置きます。質問は複数行でもかまいません。
ID:、CODE:、TYPE:、URL: は任意の1行項目で、A: と S: より前に書きます。ID: は既存の質問を更新するときだけ、その固定番号か UUID を書いてください。番号を作り出さないでください。
A:（要点）と S:（回答例）は任意で、それぞれ単独の行に書き、S: は A: の後に置きます。
更新時に省略した項目や空の項目は、保存済みの内容がそのまま残ります。
本文の行が #、Q:、A:、S:、ID:、CODE:、TYPE:、URL:、またはバッククォート3つで始まる場合は、行頭にバックスラッシュを付けてください。インポート時に取り除かれます。
TYPE: はカテゴリとは別の質問タイプです（40文字以内）。推奨値は 经历行动型、判断选择型、质询压力型、观点假设型 で、自由入力もできます。JSON では question_type を使います。シンプルな一覧も読み込めます：コード、質問、「型」で終わるタイプ、その後に次のコードかカテゴリまでのヒント。タブ区切りの4列でもかまいません。アルファベットのカテゴリは「A. カテゴリ例」のように宣言します。
ほかの項目や説明は加えず、事実でない個人の経験も作らないでください。`;
