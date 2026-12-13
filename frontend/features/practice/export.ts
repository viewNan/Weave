import { FLUENT_GAP_HOURS, FLUENT_POINTS, PASS_SCORE, fluentProgress, scoredFluentCount, questionCode, ratingLabels, studyDay, type Attempt, type PracticeGroup, type PracticeItem, type PracticeSet } from './domain.ts';
import { demoMode } from '../../shared/demo.ts';

export type PracticeExportSnapshot = {
  schema_version: 1; exported_at: string; scope: 'current' | 'all'; timezone: 'Asia/Tokyo'; study_day_boundary: '04:00'; numbering_last_allocated: number;
  sets: (PracticeSet & { created_at: string })[];
  groups: (PracticeGroup & { name_key: string })[];
  items: (Pick<PracticeItem, 'id' | 'question_number' | 'group_id' | 'prompt' | 'outline' | 'question_type' | 'code' | 'script' | 'reference_url' | 'sort_order' | 'starred' | 'archived' | 'revision'> & { prompt_key: string })[];
  attempts: (Attempt & { sequence: number })[];
  /** Company lists and per-company answers; attempts with a variant_id practised that variant, not the shared answer. */
  companies?: { id: string; name: string; note: string; archived: number; created_at: string }[];
  company_items?: { company_id: string; item_id: string; sort_order: number; archived: number }[];
  variants?: { id: string; company_id: string; item_id: string; outline: string; script: string; archived: number; revision: number }[];
};

function fenced(value: string, language = 'text') {
  const longest = Math.max(0, ...[...value.matchAll(/`+/g)].map(match => match[0].length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}${language}\n${value}\n${fence}`;
}
function heading(value: string) { return value.replace(/\r\n?|\n/g, ' ').replace(/[\\`*_{}\[\]()#+.!<>|~]/g, '\\$&'); }
const json = (value: unknown) => fenced(JSON.stringify(value, null, 2), 'json');

/** The wording around the data. Stored values (ratings, question types, names) and metadata keys stay as saved in both languages. */
type Counts = { total: number; fluent: number; shaky: number; unknown: number; unrated: number };
type Progress = ReturnType<typeof fluentProgress>;
const chinese = {
  title: 'Weave 练习题库完整导出', exportedAt: (at: string) => `导出时间（UTC）：${at}`,
  scope: (all: boolean, day: string) => `范围：${all ? '全部题库' : '所选题库'}；学习日：${day}；时区：Asia/Tokyo；凌晨 04:00 分界。`,
  totals: (sets: number, groups: number, items: number, attempts: number) => `共 ${sets} 个题库、${groups} 个分类、${items} 道题、${attempts} 条记录（包含已归档题目和已删除记录）。`,
  guideTitle: '给 AI 的说明',
  guide: ['请用固定题目编号（如 Q0001）对应每道题，回复时保留编号。编号与显示顺序无关，不要根据排序重新编号。题目 UUID 同时保留，便于机器精确匹配。',
    `流畅进度规则：有效流畅记录每次 +${FLUENT_POINTS}，但距同题上一次流畅不足 ${FLUENT_GAP_HOURS} 小时的不加分；卡顿/不会/未评级 +0，最高 ${PASS_SCORE}。只统计 deleted=0 的有效记录。统计与积分是导出时按历史重算的结果，不是额外练习记录。`,
    '达到目标不等于客观掌握。修改过的记录显示其当前值，本导出不包含修改前的操作审计。请勿补造经历、研究结果或不存在的练习。',
    '本文件供阅读、AI 整理和保留数据使用，不是当前内容导入框的格式，尚无一键恢复全部历史的功能。'],
  metadata: '导出元数据', set: '题库', setMetadata: '题库元数据：', group: '分类', groupMetadata: '分类元数据：', archived: '（已归档）',
  type: '题目分类：', prompt: '题目：', outline: '关键词提示：', script: '参考稿：', ratings: ratingLabels, unrated: '未评级',
  counts: (c: Counts) => `统计：共练 ${c.total} 次；流畅 ${c.fluent} 次；卡顿 ${c.shaky} 次；不会 ${c.unknown} 次；未评级 ${c.unrated} 次。`,
  today: (count: number, latest: string, p: Progress) => `今日 ${count} 次；最近评级：${latest}；流畅进度 ${p.score}/${PASS_SCORE}；还差 ${p.remaining} 次流畅记录。`,
  status: (p: Progress, deleted: number) => `状态：${p.status === 'passed' ? '目标达成' : p.status === 'review' ? '待复习' : '积累中'}；另有 ${deleted} 条已删除记录，不参与上述统计。`,
  itemMetadata: '题目元数据（固定编号、UUID、展示编号、参考链接、分类、星标、排序、归档及版本）：', history: '逐次练习记录（完整保留序号、UUID、时间、学习日、评级、备注和删除标记）：',
  companies: '企业清单', companiesGuide: '每家公司一份清单。清单里的题有本公司版时用本公司版（自己的要点、参考稿和练习记录），否则用通用回答。本公司版的记录不计入通用回答的进度。',
  company: '企业', companyMetadata: '企业元数据：', removed: '（已移出清单）', shared: (label: string, removed: string) => `${label}：通用回答${removed}`,
  variant: (label: string, removed: string, count: number, score: number) => `${label}：本公司版${removed}；共练 ${count} 次；流畅进度 ${score}/${PASS_SCORE}`,
  variantOutline: '本公司版关键词提示：', variantScript: '本公司版参考稿：', variantMetadata: '本公司版元数据：',
};
const japanese: typeof chinese = {
  title: 'Weave 面接練習データの完全エクスポート', exportedAt: at => `エクスポート日時（UTC）：${at}`,
  scope: (all, day) => `範囲：${all ? 'すべての質問セット' : '選択した質問セット'}／学習日：${day}／タイムゾーン：Asia/Tokyo（午前4:00で日付切り替え）`,
  totals: (sets, groups, items, attempts) => `質問セット ${sets}件、カテゴリ ${groups}件、質問 ${items}問、練習記録 ${attempts}件（アーカイブ済みの質問と削除済みの記録を含む）。`,
  guideTitle: 'AI への説明',
  guide: ['各質問は固定の質問番号（例：Q0001）で照合し、返答でも番号をそのまま残してください。番号は表示順とは関係ないため、並び順に合わせて振り直さないでください。機械的に正確に照合できるよう、質問の UUID も残しています。',
    `スムーズ進捗のルール：有効な「スムーズ」の記録1回につき +${FLUENT_POINTS}。ただし、同じ質問で前回のスムーズから${FLUENT_GAP_HOURS}時間未満の場合は加点しません。つかえた・答えられない・未評価は +0、上限は ${PASS_SCORE} です。deleted=0 の有効な記録だけを集計します。統計と点数はエクスポート時に履歴から再計算した結果で、別の練習記録ではありません。`,
    '目標達成は、客観的に習得したことを意味しません。編集した記録は現在の値を表示しており、編集前の操作履歴は含みません。経験、研究成果、存在しない練習を作り出さないでください。',
    'このファイルは閲覧、AI による整理、データ保管のためのものです。インポート欄の形式とは異なり、すべての履歴を一括で復元する機能はまだありません。'],
  metadata: 'エクスポートのメタデータ', set: '質問セット', setMetadata: '質問セットのメタデータ：', group: 'カテゴリ', groupMetadata: 'カテゴリのメタデータ：', archived: '（アーカイブ済み）',
  type: '質問タイプ：', prompt: '質問：', outline: '要点：', script: '回答例：', ratings: { fluent: 'スムーズ', shaky: 'つかえた', unknown: '答えられない' }, unrated: '未評価',
  counts: c => `統計：練習 ${c.total}回／スムーズ ${c.fluent}回／つかえた ${c.shaky}回／答えられない ${c.unknown}回／未評価 ${c.unrated}回`,
  today: (count, latest, p) => `今日 ${count}回／最新の評価：${latest}／スムーズ進捗 ${p.score}/${PASS_SCORE}／目標まであとスムーズ ${p.remaining}回`,
  status: (p, deleted) => `状態：${p.status === 'passed' ? '目標達成' : p.status === 'review' ? '要復習' : '練習中'}（ほかに削除済みの記録が ${deleted}件あり、上記の統計には含みません）`,
  itemMetadata: '質問のメタデータ（固定番号、UUID、表示コード、参考リンク、カテゴリ、スター、並び順、アーカイブ、バージョン）：', history: '練習記録の一覧（通し番号、UUID、日時、学習日、評価、メモ、削除フラグをすべて保持）：',
  companies: '企業リスト', companiesGuide: '企業ごとに1つのリストがあります。リスト内の質問に企業版がある場合は企業版（専用の要点、回答例、練習記録）を、ない場合は共通の回答を使います。企業版の記録は共通の回答の進捗に含みません。',
  company: '企業', companyMetadata: '企業のメタデータ：', removed: '（リストから除外済み）', shared: (label, removed) => `${label}：共通の回答${removed}`,
  variant: (label, removed, count, score) => `${label}：企業版${removed}／練習 ${count}回／スムーズ進捗 ${score}/${PASS_SCORE}`,
  variantOutline: '企業版の要点：', variantScript: '企業版の回答例：', variantMetadata: '企業版のメタデータ：',
};

// The demo build presents companies as quiz tournaments, so its export uses the same words.
const chineseDemo: typeof chinese = { ...chinese, title: 'Weave 问答练习题库完整导出',
  companies: '赛事清单', companiesGuide: '每场赛事一份清单。清单里的题有赛事版时用赛事版（自己的要点、参考稿和练习记录），否则用通用回答。赛事版的记录不计入通用回答的进度。',
  company: '赛事', companyMetadata: '赛事元数据：',
  variant: (label, removed, count, score) => `${label}：赛事版${removed}；共练 ${count} 次；流畅进度 ${score}/${PASS_SCORE}`,
  variantOutline: '赛事版关键词提示：', variantScript: '赛事版参考稿：', variantMetadata: '赛事版元数据：' };
const japaneseDemo: typeof chinese = { ...japanese, title: 'Weave クイズ練習データの完全エクスポート',
  companies: '大会のリスト', companiesGuide: '大会ごとに1つのリストがあります。リスト内の質問に大会用の回答がある場合はそれ（専用の要点、回答例、練習記録）を、ない場合は共通の回答を使います。大会用の回答の記録は共通の回答の進捗に含みません。',
  company: '大会', companyMetadata: '大会のメタデータ：',
  variant: (label, removed, count, score) => `${label}：大会用${removed}／練習 ${count}回／スムーズ進捗 ${score}/${PASS_SCORE}`,
  variantOutline: '大会用の要点：', variantScript: '大会用の回答例：', variantMetadata: '大会用のメタデータ：' };

export function exportMarkdown(snapshot: PracticeExportSnapshot, language: 'zh-CN' | 'ja' = 'zh-CN', demo = demoMode): string {
  const words = language === 'ja' ? (demo ? japaneseDemo : japanese) : (demo ? chineseDemo : chinese);
  const day = studyDay(new Date(snapshot.exported_at)), attempts = new Map<string, PracticeExportSnapshot['attempts']>();
  for (const attempt of snapshot.attempts) {
    const key = attempt.variant_id ? `variant:${attempt.variant_id}` : attempt.item_id;
    if (!attempts.has(key)) attempts.set(key, []);
    attempts.get(key)!.push(attempt);
  }
  const lines = [`# ${words.title}`, '', words.exportedAt(snapshot.exported_at), words.scope(snapshot.scope === 'all', day),
    words.totals(snapshot.sets.length, snapshot.groups.length, snapshot.items.length, snapshot.attempts.length), '',
    `## ${words.guideTitle}`, '', ...words.guide, '', `## ${words.metadata}`, '',
    json({ schema_version: snapshot.schema_version, exported_at: snapshot.exported_at, scope: snapshot.scope, timezone: snapshot.timezone, study_day_boundary: snapshot.study_day_boundary,
      numbering_last_allocated: snapshot.numbering_last_allocated, scoring: { fluent_points: FLUENT_POINTS, pass_score: PASS_SCORE, daily_cap: null, min_gap_hours: FLUENT_GAP_HOURS } }), ''];
  for (const set of snapshot.sets) {
    lines.push(`## ${words.set}：${heading(set.name)}`, '', words.setMetadata, json(set), '');
    for (const group of snapshot.groups.filter(value => value.set_id === set.id)) {
      lines.push(`### ${words.group}：${heading(group.name)}${group.archived ? words.archived : ''}`, '', words.groupMetadata, json(group), '');
      for (const item of snapshot.items.filter(value => value.group_id === group.id)) {
        const history = [...(attempts.get(item.id) ?? [])].sort((a, b) => a.sequence - b.sequence);
        const valid = history.filter(value => !value.deleted), rated = valid.filter(value => value.rating !== null);
        const latest = rated.at(-1)?.rating ?? null;
        const counts = { fluent_count: valid.filter(value => value.rating === 'fluent').length, shaky_count: valid.filter(value => value.rating === 'shaky').length, unknown_count: valid.filter(value => value.rating === 'unknown').length };
        const progress = fluentProgress({ scored_count: scoredFluentCount(valid), current_rating: latest });
        const { prompt, outline, script, ...metadata } = item;
        lines.push(`#### ${questionCode(item)}${item.archived || group.archived ? words.archived : ''}`, '', words.type, fenced(item.question_type), '', words.prompt, fenced(prompt), '', words.outline, fenced(outline), '', words.script, fenced(script), '',
          words.counts({ total: valid.length, fluent: counts.fluent_count, shaky: counts.shaky_count, unknown: counts.unknown_count, unrated: valid.length - rated.length }),
          words.today(valid.filter(value => value.study_day === day).length, latest ? words.ratings[latest] : words.unrated, progress),
          words.status(progress, history.length - valid.length), '',
          words.itemMetadata, json(metadata), '', words.history, json(history), '');
      }
    }
  }
  const companies = snapshot.companies ?? [];
  if (companies.length) {
    lines.push(`## ${words.companies}`, '', words.companiesGuide, '');
    const numbers = new Map(snapshot.items.map(item => [item.id, item]));
    for (const company of companies) {
      lines.push(`### ${words.company}：${heading(company.name)}${company.archived ? words.archived : ''}`, '', words.companyMetadata, json(company), '');
      for (const row of (snapshot.company_items ?? []).filter(value => value.company_id === company.id).sort((a, b) => a.sort_order - b.sort_order)) {
        const item = numbers.get(row.item_id), variant = (snapshot.variants ?? []).find(value => value.company_id === company.id && value.item_id === row.item_id);
        const label = item ? questionCode(item) : row.item_id, removed = row.archived ? words.removed : '';
        if (!variant || variant.archived) { lines.push(`- ${words.shared(label, removed)}`); continue; }
        const valid = (attempts.get(`variant:${variant.id}`) ?? []).filter(value => !value.deleted).sort((a, b) => a.sequence - b.sequence);
        const progress = fluentProgress({ scored_count: scoredFluentCount(valid), current_rating: valid.filter(value => value.rating).at(-1)?.rating ?? null });
        lines.push(`- ${words.variant(label, removed, valid.length, progress.score)}`, '', words.variantOutline, fenced(variant.outline), '', words.variantScript, fenced(variant.script), '', words.variantMetadata, json(variant), '');
      }
      lines.push('');
    }
  }
  return lines.join('\n').trimEnd() + '\n';
}
