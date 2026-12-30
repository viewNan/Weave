export type Rating = 'fluent' | 'shaky' | 'unknown';
export const ratings: Rating[] = ['fluent', 'shaky', 'unknown'];
/** Keep first-rating order even after going back, re-rating or shuffling the queue. */
export function roundSummary(queue: string[], visits: Record<string, { rating?: Rating; order?: number }>) {
  const rated = queue.filter(id => visits[id]?.rating).sort((a, b) => (visits[a].order ?? 0) - (visits[b].order ?? 0));
  const remaining = queue.filter(id => !visits[id]?.rating);
  const counts = { fluent: 0, shaky: 0, unknown: 0 };
  for (const id of rated) counts[visits[id].rating!]++;
  return { rated, remaining, counts, weak: queue.filter(id => visits[id]?.rating === 'shaky' || visits[id]?.rating === 'unknown') };
}
export const ratingLabels = { fluent: '流畅', shaky: '卡顿', unknown: '不会' };
export const FLUENT_POINTS = 20;
export const PASS_SCORE = 100;
export const PASS_COUNT = PASS_SCORE / FLUENT_POINTS;
/** A fluent answer scores only when the last answer that scored for that question is at least this long ago. */
export const FLUENT_GAP_HOURS = 1.5;
/** Fluent answers that score, oldest first: drilling one question back to back adds points once. */
export function scoredFluentCount(attempts: Pick<Attempt, 'rating' | 'created_at' | 'deleted'>[]) {
  let previous = -Infinity, count = 0;
  for (const attempt of attempts) {
    if (attempt.deleted || attempt.rating !== 'fluent') continue;
    const at = Date.parse(attempt.created_at);
    if (at - previous >= FLUENT_GAP_HOURS * 3_600_000) { count++; previous = at; }
  }
  return count;
}
export const DEFAULT_DAILY_GOAL = 5;
export const MAX_SCRIPT = 100_000;
export type PracticeSet = { id: string; name: string };
export type PracticeGroup = { id: string; set_id: string; name: string; archived: number; sort_order: number };
export type Attempt = { id: string; item_id: string; rating: Rating | null; note: string; study_day: string; created_at: string; deleted: number; variant_id?: string | null };
export type PracticeItem = {
  id: string; question_number: number; group_id: string; prompt: string; outline: string; starred: number; archived: number;
  question_type: string; code: string; script: string; reference_url: string;
  sort_order: number; revision: number; today_count: number; current_rating: Rating | null;
  latest_id: string | null; latest_rating: Rating | null; last_rated_at: string | null;
  total_count: number; fluent_count: number; shaky_count: number; unknown_count: number;
  /** Fluent answers that count towards progress (see FLUENT_GAP_HOURS); fluent_count is every fluent answer. */
  scored_count: number;
};
/** `setId` is the first selected set (target for import and management); `setIds` is the whole selection. */
export type PracticeTemplate = { id: string; name: string; source: string; archived: number; created_at: string; updated_at: string };
export type PracticeInterview = { id: string; company: string; company_id: string | null; stage: string; day: string; source: string; note: string; archived: number; created_at: string; updated_at: string };
/** `group_id` is the company's own category in the company bank, created when its first own question is added. */
export type PracticeCompany = { id: string; name: string; note: string; archived: number; created_at: string; updated_at: string; group_id: string | null };
/** One row of a company list. Prompt and question fields come from the question; outline, script and progress come from
 *  the company's variant when `variant_id` is set, otherwise from the shared answer. `revision` stays the question's
 *  revision (it guards practice records); `variant_revision` guards edits to the variant. */
export type CompanyItem = PracticeItem & { company_id: string; variant_id: string | null; variant_revision: number | null; group_name: string;
  /** The question or its category is archived; the row still shows and can be practised from the company. */
  hidden: number;
  /** The question sits in this company's own category. */
  own: number; list_order: number;
  /** The shared answer, for comparing while writing the company version. */
  shared_outline: string; shared_script: string };
/** `group_ids` is a JSON array of module (category) ids; a plan practises those modules plus its pasted codes. */
export type PracticePlan = { id: string; day: string; title: string; group_ids: string; source: string; done: number; archived: number; created_at: string; updated_at: string };
export type Dashboard = { companies: PracticeCompany[]; companyItems: CompanyItem[]; companySetId: string; interviews: PracticeInterview[]; plans: PracticePlan[]; templates: PracticeTemplate[]; sets: PracticeSet[]; setId: string; setIds: string[]; groups: PracticeGroup[]; items: PracticeItem[]; day: string; dailyGoal: number };
export type ImportFields = { group: string; prompt: string; outline: string; question_type: string; code: string; script: string; reference_url: string };
export type ImportChange = { kind: 'added' | 'updated'; item_id: string | null; question_number: number | null; before: Partial<ImportFields> | null; after: Partial<ImportFields> };
export type ImportRecord = { id: string; set_id: string; set_name: string; created_at: string; added: number; updated: number; unchanged: number };
export type Undo = { itemId: string; attemptId: string; revision: number; rating?: Rating | null; deleted?: number; note?: string };

export function questionCode(item: Pick<PracticeItem, 'question_number'>) { return `Q${String(item.question_number).padStart(4, '0')}`; }
/** The label shown to people: the optional own code, otherwise the fixed question number. */
export function displayCode(item: Pick<PracticeItem, 'code' | 'question_number'>) { return item.code || questionCode(item); }

export function parseCodeList(source: string, items: PracticeItem[]) {
  const codes = new Map<string, PracticeItem>(), numbers = new Map<string, PracticeItem>();
  for (const item of items) {
    if (item.code && !codes.has(item.code.toLowerCase())) codes.set(item.code.toLowerCase(), item);
    const number = questionCode(item).toLowerCase();
    if (!numbers.has(number)) numbers.set(number, item);
  }
  const matched: PracticeItem[] = [], unmatched: string[] = [], seen = new Set<string>();
  const find = (code: string) => codes.get(code.toLowerCase()) ?? numbers.get(code.toLowerCase());
  for (const line of source.split(/\r?\n/u)) {
    const cleaned = line.trim().replace(/^(?:[-*•]\s+|\d+[.)、]\s*)/u, '').trim();
    if (!cleaned || cleaned.startsWith('```')) continue;
    const item = find(cleaned) ?? find(cleaned.split(/[\s:：,，]/u)[0]);
    if (!item) unmatched.push(line.trim());
    else if (!seen.has(item.id)) { seen.add(item.id); matched.push(item); }
  }
  return { matched, unmatched };
}

type CodeRef = Pick<PracticeItem, 'code' | 'question_number'> & { hidden?: boolean };
const cleanCodeLine = (line: string) => line.trim().replace(/^(?:[-*•]\s+|\d+[.)、]\s*)/u, '').trim();
/** Saved code lists (templates, plans, interviews) keep the fixed Q-number, so renaming or moving a question never
 *  breaks them. A line is rewritten only when it points at exactly one question (a visible one wins over archived
 *  copies); anything else stays as typed. */
function resolveCode<T extends CodeRef>(token: string, items: T[]) {
  const key = token.toLowerCase();
  const byNumber = items.find(item => questionCode(item).toLowerCase() === key);
  if (byNumber) return byNumber;
  const byCode = items.filter(item => item.code.toLowerCase() === key), visible = byCode.filter(item => !item.hidden);
  return byCode.length === 1 ? byCode[0] : visible.length === 1 ? visible[0] : null;
}
const resolveLine = <T extends CodeRef>(cleaned: string, items: T[]) => resolveCode(cleaned, items) ?? resolveCode(cleaned.split(/[\s:：,，]/u)[0], items);
export function storedCodeList(source: string, items: CodeRef[]) {
  return source.split(/\r?\n/u).map(line => {
    const cleaned = cleanCodeLine(line);
    if (!cleaned || cleaned.startsWith('```')) return line;
    const item = resolveLine(cleaned, items);
    return item ? questionCode(item) : line;
  }).join('\n');
}
/** The questions a saved code list names, hidden ones included, in list order and each once; `missing` keeps the
 *  lines that name no single question. */
export function resolveCodeList<T extends CodeRef>(source: string, items: T[]) {
  const matched: T[] = [], missing: string[] = [];
  for (const line of source.split(/\r?\n/u)) {
    const cleaned = cleanCodeLine(line);
    if (!cleaned || cleaned.startsWith('```')) continue;
    const item = resolveLine(cleaned, items);
    if (!item) missing.push(line.trim());
    else if (!matched.includes(item)) matched.push(item);
  }
  return { matched, missing };
}
/** Company readiness: rows whose answer (the variant or the shared one) has reached the pass score. */
export function companyProgress(rows: Pick<PracticeItem, 'scored_count'>[]) {
  return { passed: rows.filter(row => row.scored_count >= PASS_COUNT).length, total: rows.length };
}
/** The editable form of a saved code list: Q-number lines show the question's own code when it has one.
 *  A code shared by several questions keeps the Q-number, so saving the list again cannot pick the wrong one. */
export function displayCodeList(source: string, items: Pick<PracticeItem, 'code' | 'question_number'>[]) {
  const byNumber = new Map(items.map(item => [questionCode(item).toLowerCase(), item])), uses = new Map<string, number>();
  for (const item of items) if (item.code) uses.set(item.code.toLowerCase(), (uses.get(item.code.toLowerCase()) ?? 0) + 1);
  return source.split(/\r?\n/u).map(line => {
    const item = byNumber.get(line.trim().toLowerCase());
    return item?.code && uses.get(item.code.toLowerCase()) === 1 ? item.code : line;
  }).join('\n');
}

export function planGroupIds(plan: Pick<PracticePlan, 'group_ids'>): string[] {
  try { const ids = JSON.parse(plan.group_ids); return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []; } catch { return []; }
}
/** Questions of a plan: its modules in list order (deep dives included), then pasted codes, each question once. */
export function planItems(plan: Pick<PracticePlan, 'group_ids' | 'source'>, items: PracticeItem[], groups: Pick<PracticeGroup, 'id'>[]) {
  const ids = new Set(planGroupIds(plan));
  const modules = listItems(items, groups.filter(group => ids.has(group.id)), true);
  const seen = new Set(modules.map(item => item.id));
  return [...modules, ...parseCodeList(plan.source, items).matched.filter(item => !seen.has(item.id))];
}
/** Calendar arithmetic on YYYY-MM-DD study days, independent of the device time zone. */
export function addDays(day: string, days: number) { return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10); }
export function daysBetween(from: string, to: string) { return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000); }
export function planDay(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`)) || addDays(value, 0) !== value) throw new PracticeError('日期无效。');
  return value;
}

export function fluentProgress(item: Pick<PracticeItem, 'scored_count' | 'current_rating'>) {
  const score = Math.min(PASS_SCORE, item.scored_count * FLUENT_POINTS);
  return { score, filled: score / FLUENT_POINTS, remaining: Math.max(0, Math.ceil((PASS_SCORE - score) / FLUENT_POINTS)),
    status: score < PASS_SCORE ? 'learning' : item.current_rating === 'fluent' ? 'passed' : 'review' } as const;
}

export function practicePriority(rating: Rating | null) {
  return rating === 'unknown' ? 0 : rating === 'shaky' ? 1 : rating === null ? 2 : 3;
}

export type StatusFilter = 'all' | 'starred' | 'unfinished';
export function isDeepDive(code: string) { return /^S[A-Za-z]\d/iu.test(code); }
/** Plain import codes use the second letter for deep dives; S1-01 still belongs to S. */
export function codeCategory(code: string) { return /^(?:S[A-Za-z]|[A-Za-z])\d+(?:-\d+)?$/iu.test(code) ? code[isDeepDive(code) ? 1 : 0].toUpperCase() : ''; }
/** Preserve category and question order, putting deep dives last inside each category. */
export function listItems(items: PracticeItem[], groups: Pick<PracticeGroup, 'id'>[], deep: boolean) {
  return groups.flatMap(group => items.filter(item => item.group_id === group.id && (deep || !isDeepDive(item.code)))
    .sort((a, b) => Number(isDeepDive(a.code)) - Number(isDeepDive(b.code))));
}
export function filterItems(items: PracticeItem[], groupId: string, status: StatusFilter, search: string) {
  const query = search.trim().toLocaleLowerCase();
  return items.filter(item => (!groupId || item.group_id === groupId) &&
    (status === 'all' || status === 'starred' && !!item.starred || status === 'unfinished' && item.scored_count < PASS_COUNT) &&
    (!query || `${item.code}\n${questionCode(item)}\n${item.prompt}\n${item.question_type}\n${item.outline}\n${item.script}`.toLocaleLowerCase().includes(query)));
}

/** Question order for a focus session. Shuffled sessions put the weakest ratings first, random within each tier. */
export function practiceQueue(items: Pick<PracticeItem, 'id' | 'current_rating'>[], shuffle: boolean, random = Math.random) {
  if (!shuffle) return items.map(item => item.id);
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  // Stable sorting keeps the shuffled order inside each priority tier.
  shuffled.sort((a, b) => practicePriority(a.current_rating) - practicePriority(b.current_rating));
  return shuffled.map(item => item.id);
}

/** Switching order mid-session keeps visited questions and re-orders only those after the current one. `bank` is in bank order. */
export function reorderQueue(queue: string[], index: number, bank: Pick<PracticeItem, 'id' | 'current_rating'>[], shuffle: boolean, random = Math.random) {
  const rest = new Set(queue.slice(index + 1));
  return [...queue.slice(0, index + 1), ...practiceQueue(bank.filter(item => rest.has(item.id)), shuffle, random)];
}

export class PracticeError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

// Japan has no daylight saving: JST minus the 04:00 boundary is UTC + 5 hours.
export function studyDay(now = new Date()) { return new Date(now.getTime() + 5 * 3_600_000).toISOString().slice(0, 10); }
export function nextStudyDayDelay(now = new Date()) {
  return Date.parse(`${studyDay(now)}T19:00:00Z`) - now.getTime();
}
export function normalized(value: string) { return value.normalize('NFC').trim().replace(/\s+/gu, ' '); }
export function text(value: unknown, max: number, required = true): string {
  if (typeof value !== 'string' || (required && !value.trim()) || value.length > max) throw new PracticeError('文本为空或超出长度限制。');
  return value.trim();
}
export function identifier(value: unknown) { return text(value, 100); }
export function rating(value: unknown): Rating | null {
  if (value === null) return null;
  if (!ratings.includes(value as Rating)) throw new PracticeError('熟练度无效。');
  return value as Rating;
}
export function isWebUrl(value: string) {
  try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; }
}
/** Only web links are stored, so a saved reference can never run script when opened. */
export function referenceUrl(value: unknown) {
  const url = text(value ?? '', 2000, false);
  if (url && !isWebUrl(url)) throw new PracticeError('参考链接需以 http:// 或 https:// 开头。');
  return url;
}
export function revision(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new PracticeError('版本无效，请刷新。');
  return value;
}

/** Names the app itself gives the company bank and each company's own category. They are stored in Chinese,
 *  so the interface shows them in the current language. Names people typed are shown as they are. */
export const COMPANY_SET_NAME = '企业专用题库', OWN_GROUP_SUFFIX = '｜专属';
export function displayName(name: string, t: (message: string) => string) {
  if (name === COMPANY_SET_NAME) return t(name);
  return name.endsWith(OWN_GROUP_SUFFIX) ? `${name.slice(0, -OWN_GROUP_SUFFIX.length)}｜${t('专属')}` : name;
}

/** How many different answers were practised today. A company's own answer is practised apart from the shared one, so
 *  each answer counts once toward the goal. */
export function practicedToday({ items, groups, companyItems }: Pick<Dashboard, 'items' | 'groups' | 'companyItems'>) {
  const open = new Set(groups.filter(group => !group.archived).map(group => group.id));
  return new Set([...items.filter(item => !item.archived && open.has(item.group_id)), ...companyItems].filter(item => item.today_count > 0)
    .map(item => `${item.id}|${'variant_id' in item ? item.variant_id ?? '' : ''}`)).size;
}
