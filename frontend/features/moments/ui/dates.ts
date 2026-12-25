import type { Language } from '../../../shared/i18n/messages';
import { dateLocale } from '../../../shared/i18n/messages';

const at = (day: string) => new Date(`${day}T00:00:00Z`);
const format = (language: Language, options: Intl.DateTimeFormatOptions, day: string) => new Intl.DateTimeFormat(dateLocale(language), { ...options, timeZone: 'UTC' }).format(at(day));
/** "12月25日"; the year appears only when it is not this year. */
export const dayLabel = (day: string, today: string, language: Language) => format(language, { month: 'long', day: 'numeric', ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) }, day);
export const monthLabel = (month: string, today: string, language: Language) => format(language, { month: 'short', ...(month.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) }, `${month}-01`);
/** Month without a year, for chart axes. */
export const axisMonth = (month: string, language: Language) => format(language, { month: 'short' }, `${month}-01`);
/** A week's Monday, short enough to stand under a house. */
export const weekSign = (monday: string, language: Language) => language === 'en' ? format(language, { month: 'short', day: 'numeric' }, monday)
  : `${Number(monday.slice(5, 7))}${language === 'ja' ? '/' : '.'}${Number(monday.slice(8))}`;
