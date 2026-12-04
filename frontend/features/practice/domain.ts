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
export const DEFAULT_DAILY_GOAL = 5;
export const MAX_SCRIPT = 100_000;
export type PracticeSet = { id: string; name: string };
export type PracticeGroup = { id: string; set_id: string; name: string; archived: number; sort_order: number };
export type Attempt = { id: string; item_id: string; rating: Rating | null; note: string; study_day: string; created_at: string; deleted: number };
export type PracticeItem = {
  id: string; question_number: number; group_id: string; prompt: string; outline: string; starred: number; archived: number;
  question_type: string; code: string; script: string; reference_url: string;
  sort_order: number; revision: number; today_count: number; current_rating: Rating | null;
  latest_id: string | null; latest_rating: Rating | null; last_rated_at: string | null;
  total_count: number; fluent_count: number; shaky_count: number; unknown_count: number;
};
/** `setId` is the first selected set (target for import and management); `setIds` is the whole selection. */
export type PracticeTemplate = { id: string; name: string; source: string; archived: number; created_at: string; updated_at: string };
export type PracticeInterview = { id: string; company: string; stage: string; day: string; source: string; note: string; archived: number; created_at: string; updated_at: string };
/** `group_ids` is a JSON array of module (category) ids; a plan practises those modules plus its pasted codes. */
export type PracticePlan = { id: string; day: string; title: string; group_ids: string; source: string; done: number; archived: number; created_at: string; updated_at: string };
export type Dashboard = { interviews: PracticeInterview[]; plans: PracticePlan[]; templates: PracticeTemplate[]; sets: PracticeSet[]; setId: string; setIds: string[]; groups: PracticeGroup[]; items: PracticeItem[]; day: string; dailyGoal: number };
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

export function fluentProgress(item: Pick<PracticeItem, 'fluent_count' | 'current_rating'>) {
  const score = Math.min(PASS_SCORE, item.fluent_count * FLUENT_POINTS);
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
    (status === 'all' || status === 'starred' && !!item.starred || status === 'unfinished' && item.fluent_count < PASS_COUNT) &&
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
