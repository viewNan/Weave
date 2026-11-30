import type { EditorialItem } from '../config/editorial-policy.ts';
import { previousJstDates } from '../server/jst-date.ts';
import type { GeneratedBrief } from './morning-brief-provider.ts';
import { normalizeNewsText, validateGeneratedBrief } from './validate-generated-brief.ts';

// Report date plus the two days before it, which covers about 48 hours.
export const FRESH_DAYS_BEFORE = 2;

const source = (value: string) => { const url = new URL(value); return `${url.hostname}${url.pathname.replace(/\/+$/, '')}`; };

/** Drops stale or already reported stories. Event dates are model-provided and not independently verified. */
export function keepFreshItems(brief: GeneratedBrief, reportDate: string, history: EditorialItem[]): GeneratedBrief {
  const dates = new Set([reportDate, ...previousJstDates(reportDate, FRESH_DAYS_BEFORE)]);
  const seenKeys = new Set(history.map(item => item.eventKey.toLowerCase()));
  const seenSources = new Set(history.flatMap(item => item.sourceUrls ?? []).map(source));
  const items = brief.items.filter(item => {
    if (!item.eventDate || !dates.has(item.eventDate)) return false;
    const knownKey = seenKeys.has(item.eventKey.toLowerCase());
    const hasNewSource = item.sourceUrls.some(url => !seenSources.has(source(url)));
    if (item.updateType === 'material_update') return hasNewSource || !knownKey;
    return !knownKey && hasNewSource;
  });
  if (!items.length) throw new Error('没有找到最近 48 小时内尚未报道的新闻，未保存结果。');
  if (items.length === brief.items.length) return brief;
  // The saved text must not keep describing dropped stories.
  const speechText = normalizeNewsText(items.map(item => `${item.headline}\n${item.summary}`).join('\n\n'), items.length);
  return validateGeneratedBrief({ title: items[0].headline, speechText, items });
}
