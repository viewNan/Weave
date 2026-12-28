'use client';
import { useState } from 'react';
import { Check } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { amountLabels, amountsFor, monthQuestions, type Amount, type AnswerKey, type MonthAnswers, type MonthRecord } from '../domain';
import { monthLabel } from './dates';
import s from './moments.module.css';

type Props = { month: string; today: string; record?: MonthRecord; save: (month: string, answers: MonthAnswers, revision: number | null) => Promise<void>; close: () => void };
export default function MonthForm({ month, today, record, save, close }: Props) {
  const { language, t } = useLanguage();
  const [answers, setAnswers] = useState<MonthAnswers>(record?.answers ?? {}), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const pick = (key: AnswerKey, amount: Amount) => setAnswers(({ [key]: old, ...rest }) => old === amount ? rest : { ...rest, [key]: amount });
  async function done() {
    setBusy(true); setError('');
    try { await save(month, answers, record?.revision ?? null); close(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : ''); setBusy(false); }
  }
  return <div className={s.month}>
    <header><button type="button" aria-label={t('返回，不保存')} onClick={close}>‹</button><h2>{month === today.slice(0, 7) ? t('这个月，回想一下') : t('{0}，回想一下', monthLabel(month, today, language))}</h2></header>
    <p className={s.small}>{t('大概就行，不填也没关系。')}</p>
    {monthQuestions.map(question => <section key={question.key}><h3>{t(question.title)}</h3>
      {question.answers.map(answer => <div key={answer.key} className={s.how} role="group" aria-label={t(question.answers.length > 1 ? answer.label : question.title)}>
        {question.answers.length > 1 && <span>{t(answer.label)}</span>}
        <div>{amountsFor(answer.key).map(amount => <button key={amount} type="button" aria-pressed={answers[answer.key] === amount} data-soft={amount === 'forgot' || amount === 'absent'} onClick={() => pick(answer.key, amount)}>{t(amountLabels[amount])}</button>)}</div>
      </div>)}
    </section>)}
    {error && <p className={s.error} role="alert">{t(error)}</p>}
    <button type="button" className={`${s.save} ${s.wide}`} aria-label={t('好了')} title={t('好了')} disabled={busy} onClick={() => void done()}><Check aria-hidden="true" /></button>
  </div>;
}
