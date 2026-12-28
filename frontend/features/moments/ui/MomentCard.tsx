'use client';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { changedMind, type Moment } from '../domain';
import { Sign } from './art';
import { dayLabel } from './dates';
import s from './moments.module.css';

/** A note in the list. A dot after the day says the decision was looked back on, in orange when the answer has changed since. */
export default function MomentCard({ moment, today, open }: { moment: Moment; today: string; open: () => void }) {
  const { language, t } = useLanguage(), changed = changedMind(moment);
  return <button type="button" className={s.rec} aria-haspopup="dialog" onClick={open}><Sign kind={moment.kind} size={46} ears={!!moment.care} /><span><b>{moment.text}</b>
    <span className={s.small}>{dayLabel(moment.happened_on, today, language)}{moment.source === 'ai' && `${t('，')}${t('AI 帮忙记的')}`}
      {moment.kind === 'decision' && moment.look_back && <i className={s.dot} data-changed={changed} role="img" aria-label={t(changed ? '想法变了' : '回头看过')} />}</span></span></button>;
}
