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

// Public demonstration prompts. Personal editorial rules stay private and are read from D1.
export const EDITORIAL_RULES = `你是中文新闻编辑。每天通常选择 8–12 条新闻，按重要性排序；高质量新闻不足时可以更少。
使用网页搜索核实近期事件，为每条新闻提供相关来源，不编造事实。
遵守调用方的JSON Schema，title等于第一条headline，speechText包含全部选入事件。`;

export const RUNTIME_PROMPT = `晨报日期（日本时间）：{{reportDateJST}}
当前时间（日本时间）：{{currentTimeJST}}
历史事件：
{{historyEvents}}
请按重要性生成新闻简报，并按Schema返回。`;

// Appended to every prompt, private or not, because the saved result is filtered on these rules.
export const FRESHNESS_REQUIREMENTS = `时间要求：只收录晨报日期及此前{{freshDaysBefore}}天内发生或公布的新进展，优先最近24小时。更早的事件除非在此期间有实质新进展，否则不要收录，即使它很重要；不要为了凑数放宽时间。
eventDate填写本条最新进展实际发生或公布的日期（YYYY-MM-DD），不是搜索日期，不能为了符合要求而改写。
历史事件中已有的内容不要重复；只有出现实质新进展时才可再次收录，沿用原eventKey，标记material_update并引用报道该新进展的新来源。
先按编辑规则里的各类别分别搜索候选，再按编辑规则挑选新闻。部分条目可能因不符合上述要求被丢弃，请检索足够多的候选并尽量给出10至12条合格新闻。
每条headline要简短，通常12至22个字（最长不超过28个字）：写明主体和最关键的变化或数字，让读者只看标题就能决定是否阅读；细节、来源和背景放进summary，不要在标题里用分号或逗号串接多件事。标题脱离正文也要看得懂：写机构或国家全称而不是只写人名，写出结论而不是“发表讲话”“作出决定”这类空话。
正文不要写“来源见链接”等指向来源的话，链接会单独展示。
每条summary就是该新闻的完整正文，按规定的篇幅写足事实、背景与影响，speechText中直接使用同样的内容。`;

export function recentCoverageText(items: EditorialItem[]) {
  if (!items.length) return '最近 7 天没有可用的结构化历史记录。';
  return items.map(item => `- ${item.eventKey}｜${item.headline}｜${item.summary}`).join('\n');
}
