import { amountLabels, addMonths, followUpLabels, followUps, kindLabels, lookBackLabels, monthQuestions, type Moment, type MonthRecord } from './domain.ts';

type Translate = (message: string, ...values: (string | number)[]) => string;
export type ExportRange = 'month' | 'half' | 'all';
/** First day covered by a range; empty means everything. */
export const rangeStart = (range: ExportRange, today: string) => range === 'all' ? '' : `${range === 'month' ? today.slice(0, 7) : addMonths(today.slice(0, 7), -5)}-01`;

/** One note to paste elsewhere: the words, then any answers under their questions. */
export const noteText = (moment: Moment, t: Translate) => [moment.text, ...followUps.filter(key => moment[key]).map(key => `${t(followUpLabels[key])}\n${moment[key]}`),
  ...(moment.kind === 'decision' && moment.look_back_note ? [`${t('现在回头看')}${t('：')}${t(lookBackLabels[moment.look_back])}\n${moment.look_back_note}`] : [])].join('\n\n');
const oneLine = (words: string) => words.replace(/\s*\n\s*/gu, ' ');

/** Notes and monthly look-backs as Markdown, newest first, in the interface language. Only the owner's words and choices: no totals. */
export function exportMoments(moments: Moment[], months: MonthRecord[], range: ExportRange, today: string, t: Translate) {
  const start = rangeStart(range, today), lines = [`# ${t('闪光点')}`, ''];
  for (const moment of moments.filter(value => value.happened_on >= start)) {
    lines.push(`## ${moment.happened_on}`, '', moment.text, '', `- ${t(kindLabels[moment.kind])}`);
    if (moment.source === 'ai') lines.push(`- ${t('AI 帮忙记的')}`);
    for (const key of followUps) if (moment[key]) lines.push(`- ${t(followUpLabels[key])} ${oneLine(moment[key])}`);
    if (moment.kind === 'decision') {
      lines.push(`- ${t('现在回头看')}${t('：')}${t(lookBackLabels[moment.look_back])}${moment.look_back_note && ` ${oneLine(moment.look_back_note)}`}`);
      for (const past of [...moment.look_back_past].reverse()) lines.push(`- ${past.on ? t('{0}选过「{1}」', past.on, t(lookBackLabels[past.answer])) : t('之前选过「{0}」', t(lookBackLabels[past.answer]))}${past.note && ` ${oneLine(past.note)}`}`);
    }
    lines.push('');
  }
  const filled = months.filter(value => value.month >= start.slice(0, 7) && Object.keys(value.answers).length).reverse();
  if (filled.length) lines.push(`# ${t('每月回想')}`, '');
  for (const { month, answers } of filled) {
    lines.push(`## ${month}`, '');
    for (const question of monthQuestions) for (const answer of question.answers) {
      const amount = answers[answer.key];
      if (amount) lines.push(`- ${question.answers.length > 1 ? `${t(question.title)}${t('：')}` : ''}${t(question.answers.length > 1 ? answer.label : question.title)}${t('：')}${t(amountLabels[amount])}`);
    }
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
