import type { EditorialItem } from '../config/editorial-policy.ts';
import { previousJstDates, weekdayForJstDate } from '../server/jst-date.ts';
import type { GeneratedBrief } from './morning-brief-provider.ts';
import { validateGeneratedBrief } from './validate-generated-brief.ts';

// Report date plus the two days before it. Monday reaches back to Friday because weekends carry little news.
export const freshDaysBefore = (reportDate: string) => weekdayForJstDate(reportDate) === '1' ? 3 : 2;

const source = (value: string) => { const url = new URL(value); return `${url.hostname}${url.pathname.replace(/\/+$/, '')}`; };

/** Drops stale or already reported stories. Event dates are model-provided and not independently verified. */
export function keepFreshItems(brief: GeneratedBrief, reportDate: string, history: EditorialItem[]): GeneratedBrief {
  const dates = new Set([reportDate, ...previousJstDates(reportDate, freshDaysBefore(reportDate))]);
  const seenKeys = new Set(history.map(item => item.eventKey.toLowerCase()));
  const seenSources = new Set(history.flatMap(item => item.sourceUrls ?? []).map(source));
  const dropped: Array<{ eventKey: string; eventDate?: string; reason: 'date' | 'repeat' }> = [];
  const items = brief.items.filter(item => {
    const knownKey = seenKeys.has(item.eventKey.toLowerCase());
    const hasNewSource = item.sourceUrls.some(url => !seenSources.has(source(url)));
    const fresh = Boolean(item.eventDate && dates.has(item.eventDate));
    const unreported = item.updateType === 'material_update' ? hasNewSource || !knownKey : !knownKey && hasNewSource;
    if (!fresh || !unreported) dropped.push({ eventKey: item.eventKey, eventDate: item.eventDate, reason: fresh ? 'repeat' : 'date' });
    return fresh && unreported;
  });
  console.info('Morning brief freshness filter.', { reportDate, received: brief.items.length, kept: items.length, dropped });
  if (!items.length) throw new Error('没有找到时间范围内尚未报道的新闻，未保存结果。');
  if (items.length === brief.items.length) return brief;
  // Revalidating rebuilds the title and numbered text without the dropped stories.
  return validateGeneratedBrief({ ...brief, items });
}
