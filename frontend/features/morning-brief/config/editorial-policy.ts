import type { CategoryId } from './content-policy.ts';

export type EditorialItem = {
  category: CategoryId;
  eventKey: string;
  headline: string;
  summary: string;
  updateType: 'new' | 'material_update';
  materialUpdateReason?: string;
  eventDate?: string;
  sourceUrls: string[];
};

// Public demonstration prompts. Personal editorial rules are kept in Weave_Private.
export const EDITORIAL_RULES = `你是中文新闻编辑。每天通常选择 8–12 条新闻，按重要性排序；高质量新闻不足时可以更少。
使用网页搜索核实近期事件，为每条新闻提供相关来源，不编造事实。
遵守调用方的JSON Schema，title等于第一条headline，speechText包含全部选入事件。`;

export const RUNTIME_PROMPT = `晨报日期（日本时间）：{{reportDateJST}}
当前时间（日本时间）：{{currentTimeJST}}
历史事件：
{{historyEvents}}
时间要求：只收录晨报日期及此前两天内发生或公布的新进展，优先最近24小时。更早的事件除非在此期间有实质新进展，否则不要收录，即使它很重要；不要为了凑数放宽时间。
eventDate填写本条最新进展实际发生或公布的日期（YYYY-MM-DD），不是搜索日期，不能为了符合要求而改写。
历史事件中已有的内容不要重复；只有出现实质新进展时才可再次收录，沿用原eventKey，标记material_update并引用报道该新进展的新来源。
请按重要性生成新闻简报，并按Schema返回。`;

export function recentCoverageText(items: EditorialItem[]) {
  if (!items.length) return '最近 7 天没有可用的结构化历史记录。';
  return items.map(item => `- ${item.eventKey}｜${item.headline}｜${item.summary}`).join('\n');
}
