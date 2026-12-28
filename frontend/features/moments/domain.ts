// Private notes: what happened, in the owner's own words. Nothing here scores, counts streaks or judges a note.
import { planDay, PracticeError, text } from '../practice/domain.ts';

export const kinds = ['rough', 'decision', 'surprise', 'told', 'curious', 'other'] as const;
export type Kind = typeof kinds[number];
/** Chinese source strings; the page passes them through t(). */
export const kindLabels: Record<Kind, string> = { rough: '不太顺', decision: '做了个决定', surprise: '没想到', told: '有人跟我说', curious: '好奇', other: '其他' };

export const followUps = ['context', 'hard', 'did', 'later', 'care'] as const;
export type FollowUp = typeof followUps[number];
export const followUpLabels: Record<FollowUp, string> = { context: '本来是什么情况？', hard: '难在哪儿？', did: '那你怎么做的？', later: '后来呢？', care: '你当时最在意什么？' };
/** What a question asks for, before it is answered. */
export const invites: Record<FollowUp, [title: string, hint: string]> = {
  context: ['补充当时的预期或背景', '当时原本以为会怎样？（选填）'], hard: ['难在哪儿', '当时卡在哪一步？（选填）'], did: ['那你怎么做的', '最后做了什么？（选填）'],
  later: ['后来呢', '结果怎么样了？（选填）'], care: ['你当时最在意什么', '心里最放不下的是哪一点？（选填）'],
};

export const lookBacks = ['same', 'different', 'unsure'] as const;
export type LookBack = typeof lookBacks[number] | '';
export const lookBackLabels: Record<LookBack, string> = { same: '还会这么选', different: '会换个做法', unsure: '说不清', '': '先放着' };
export const lookHints: Record<Exclude<LookBack, ''>, string> = { same: '现在看，当时做对了什么？（可不填）', different: '如果重来一次，你会怎么调整？', unsure: '还在观察什么，或卡在哪里？' };

/** Offered only when asked for. */
export const prompts = ['最近有什么事，跟你想的不一样？', '最近有没有什么，是你改了又改的？', '最近有没有谁找你聊过什么？', '有没有哪次，话到嘴边没说？'];

/** An earlier look-back; `on` is empty when the day was not kept. */
export type PastLook = { answer: LookBack; note: string; on: string };
export type Moment = Record<FollowUp, string> & {
  /** `happened_on` is the day the note was written, in Japan; nothing sets another one. */
  id: string; text: string; kind: Kind; happened_on: string; source: 'me' | 'ai';
  look_back: LookBack; look_back_note: string; look_back_on: string; look_back_past: PastLook[];
  revision: number; created_at: string; updated_at: string;
};

/** Past this many characters a note is read as a text, not as one line. */
export const isLong = (text: string) => text.length > 80;
/** Whether an earlier look-back said something else. */
export const changedMind = (moment: Moment) => moment.look_back_past.some(past => past.answer !== moment.look_back);

export const amounts = ['none', 'few', 'many', 'forgot', 'absent'] as const;
export type Amount = typeof amounts[number];
export const amountLabels: Record<Amount, string> = { none: '没有', few: '一两次', many: '好几次', forgot: '想不起来', absent: '这个月没遇到' };
/** `title` heads the monthly form, `chart` the same question above its chart. */
export const monthQuestions = [
  { key: 'speaking', tab: '说话', title: '跟老师、上司说话的时候', chart: '跟老师、上司说话的时候', answers: [{ key: 'spoke', label: '说了自己的想法' }, { key: 'held', label: '话到嘴边，没说' }] },
  { key: 'mind', tab: '改主意', title: '改了主意', chart: '改主意的时候，是因为', answers: [{ key: 'convinced', label: '觉得对方说得对' }, { key: 'pleasing', label: '怕对方不高兴' }] },
  { key: 'stopping', tab: '停下来的事', title: '有些事没再做', chart: '有些事没再做，是因为', answers: [{ key: 'chose', label: '自己决定不做的' }, { key: 'drifted', label: '不知不觉就没做了' }] },
  { key: 'first', tab: '先想好', title: '问别人之前，自己先想好了', chart: '问别人之前', answers: [{ key: 'thought', label: '自己先想好了' }] },
] as const;
export type AnswerKey = typeof monthQuestions[number]['answers'][number]['key'];
export type MonthAnswers = Partial<Record<AnswerKey, Amount>>;
export type MonthRecord = { month: string; answers: MonthAnswers; revision: number };
/** Only "thought it through first" can have had no chance to happen. */
export const amountsFor = (key: AnswerKey): readonly Amount[] => key === 'thought' ? amounts : amounts.slice(0, 4);
const answerKeys: readonly string[] = monthQuestions.flatMap(question => question.answers.map(answer => answer.key));

/** The calendar date in Japan (UTC+9, no daylight saving). */
export const japanToday = (now = new Date()) => new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
/** The time a note was written, on the Japanese clock, to the minute. */
export const writtenTime = (created: string) => new Date(Date.parse(created) + 9 * 3_600_000).toISOString().slice(11, 16);

export function kind(value: unknown): Kind {
  if (!kinds.includes(value as Kind)) throw new PracticeError('请求格式无效。');
  return value as Kind;
}
export function lookBack(value: unknown): LookBack {
  if (value !== '' && !lookBacks.includes(value as typeof lookBacks[number])) throw new PracticeError('请求格式无效。');
  return value as LookBack;
}
export function pastDay(value: unknown, today: string) {
  const day = planDay(value);
  if (day > today) throw new PracticeError('不能选今天以后的日子。');
  return day;
}
export const momentText = (value: unknown) => text(value, 10_000);
export const answerText = (value: unknown) => text(value, 5000, false);
export function pastMonth(value: unknown, today: string) {
  if (typeof value !== 'string') throw new PracticeError('日期无效。');
  return pastDay(`${value}-01`, today).slice(0, 7);
}
export function monthAnswers(value: unknown): MonthAnswers {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PracticeError('请求格式无效。');
  for (const [key, amount] of Object.entries(value))
    if (!answerKeys.includes(key) || !amountsFor(key as AnswerKey).includes(amount as Amount)) throw new PracticeError('请求格式无效。');
  return value as MonthAnswers;
}

const parts = (day: string) => day.split('-').map(Number) as [number, number, number];
/** The Monday of the week a day belongs to. */
export function weekOf(day: string) {
  const [year, month, date] = parts(day), value = new Date(Date.UTC(year, month - 1, date));
  value.setUTCDate(value.getUTCDate() - (value.getUTCDay() + 6) % 7);
  return value.toISOString().slice(0, 10);
}
export function addMonths(month: string, count: number) {
  const [year, value] = parts(`${month}-1`);
  return new Date(Date.UTC(year, value - 1 + count, 1)).toISOString().slice(0, 7);
}
/** The last `count` months, oldest first, ending with the month of `today`. */
export const recentMonths = (today: string, count: number) => Array.from({ length: count }, (_, index) => addMonths(today.slice(0, 7), index + 1 - count));

/** Newest first; notes of the same day keep the order they were written in. */
export const newestFirst = (a: Moment, b: Moment) => b.happened_on.localeCompare(a.happened_on) || b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id);
