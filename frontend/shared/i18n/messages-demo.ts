// Wording the company demo build uses instead of the normal interface text, keyed by the Chinese source string
// like messages.ts. The demo presents the practice tool as a trivia-quiz trainer: companies become quiz
// tournaments, interviews become match days and the question types become quiz styles. The personal site
// never reads this file (see translate() in messages.ts), so its own wording stays as it is.
import type { Language } from './messages.ts';

type Override = Record<Language, string>;

export const demoMessages: Readonly<Record<string, Override>> = {
  // Practice page and navigation
  "面试练习": { 'zh-CN': '冷知识问答', en: 'Trivia quiz', ja: '雑学クイズ' },
  "题库、计划与面试": { 'zh-CN': '题库、计划与赛事', en: 'Questions, plans & tournaments', ja: '質問セット・練習プラン・大会' },
  "练习清单": { 'zh-CN': '问答练习', en: 'Quiz practice', ja: 'クイズ練習' },
  "数据服务暂不可用，请确认练习清单迁移已应用。": { 'zh-CN': '数据服务暂不可用，请确认问答练习的迁移已应用。', en: 'Storage is unavailable. Check that the practice migration has been applied.', ja: 'データサービスを利用できません。クイズ練習の移行が適用されているか確認してください。' },

  // Question types become quiz styles
  "经历行动型": { 'zh-CN': '一问一答', en: 'Quick recall', ja: '一問一答' },
  "判断选择型": { 'zh-CN': '选择题', en: 'Multiple choice', ja: '選択問題' },
  "质询压力型": { 'zh-CN': '陷阱题', en: 'Trick question', ja: 'ひっかけ問題' },
  "观点假设型": { 'zh-CN': '推理题', en: 'Reasoning', ja: '推理・連想' },

  // Answer-frame cards
  "型 1｜经历行动型（怎么做的 / 怎么解决的）": { 'zh-CN': '型 1｜一问一答（马上说出答案）', en: 'Type 1 | Quick recall (say the answer right away)', ja: '型1｜一問一答（すぐに答えを言う）' },
  "结论 → 当时课题 → 自己的具体工夫（1–2点） → 变化/结果": { 'zh-CN': '先说答案 → 补一句理由 → 加一个记忆小窍门', en: 'Answer first → a one-line reason → a memory hook', ja: '答えを先に言う → 理由を一言 → 覚え方のヒントを添える' },
  "型 2｜判断选择型（为什么选 A / 怎么决策）": { 'zh-CN': '型 2｜选择题（从选项里挑）', en: 'Type 2 | Multiple choice (pick from the options)', ja: '型2｜選択問題（選択肢から選ぶ）' },
  "结论 → 判断基准（比较维度） → 放弃另一方案的理由 → 实际结果": { 'zh-CN': '先排除明显不对的 → 比较剩下的 → 说出选它的依据', en: 'Rule out the clearly wrong ones → compare the rest → give your reason', ja: '明らかに違う選択肢を消す → 残りを比べる → 選んだ根拠を言う' },
  "型 3｜质询压力型（样本少 / 局限 / 反对 / 转行）": { 'zh-CN': '型 3｜陷阱题（“不是”“例外”）', en: 'Type 3 | Trick question (“not”, “except”)', ja: '型3｜ひっかけ問題（「〜ではない」「例外」）' },
  "先正面承认事实或局限 → 客观原因或权衡 → 已采取的补救 / 今后课题": { 'zh-CN': '听完整道题 → 留意否定词和例外 → 检查是不是想当然', en: 'Hear the whole question → watch for “not” and exceptions → check your assumptions', ja: '問題文を最後まで聞く → 否定や例外の言葉に注意 → 思い込みでないか確かめる' },
  "型 4｜观点假设型（如果发生 XX 怎么办）": { 'zh-CN': '型 4｜推理题（如果……会怎样）', en: 'Type 4 | Reasoning (what would happen if…)', ja: '型4｜推理・連想（もし〜ならどうなるか）' },
  "结论（核心原则） → 拆分判断条件 → 具体沟通与行动步骤": { 'zh-CN': '先说结论 → 列出线索 → 一步步推到答案', en: 'Conclusion first → list the clues → reason step by step', ja: '結論を先に言う → 手がかりを並べる → 一歩ずつ答えに近づける' },

  // Match days (the schedule)
  "添加面试": { 'zh-CN': '添加比赛', en: 'Add match', ja: '本番の日程を追加' },
  "编辑面试": { 'zh-CN': '编辑比赛', en: 'Edit match', ja: '本番の日程を編集' },
  "编辑面试：{0}": { 'zh-CN': '编辑比赛：{0}', en: 'Edit match: {0}', ja: '本番の日程を編集：{0}' },
  "{0} 场面试": { 'zh-CN': '{0} 场比赛', en: '{0} matches', ja: '本番 {0}件' },
  "请用日语按下面的顺序逐题面试我：每次只问一题，等我回答后再问下一题。": { 'zh-CN': '请用日语按下面的顺序逐题考我：每次只出一题，等我回答后再出下一题。', en: 'Quiz me in Japanese on the questions below, in order: ask one question at a time and wait for my answer before the next.', ja: '日本語で、以下の順番どおりにクイズを出してください。1回に1問ずつ出題し、私が答えてから次の問題に進んでください。' },
  "这是我即将参加的面试：{0}{1}。请按这场面试最可能问到的内容出题。": { 'zh-CN': '这是我即将参加的比赛：{0}{1}。请按这场比赛最可能出的内容出题。', en: 'This is my upcoming quiz match: {0}{1}. Pick the questions this match is most likely to ask.', ja: 'これから出場する大会です：{0}{1}。この大会で出題されそうな内容に沿って問題を選んでください。' },
  "公司": { 'zh-CN': '赛事', en: 'Tournament', ja: '大会' },
  "岗位 / 轮次（可选）": { 'zh-CN': '轮次（可选）', en: 'Round (optional)', ja: 'ラウンド（任意）' },
  "例：SE 二次面试": { 'zh-CN': '例：半决赛', en: 'e.g. Semi-final', ja: '例：準決勝' },
  "面试日期": { 'zh-CN': '比赛日期', en: 'Match date', ja: '本番の日' },
  "归档面试": { 'zh-CN': '归档比赛', en: 'Archive match', ja: '本番の日程をアーカイブ' },
  "找不到面试。": { 'zh-CN': '找不到比赛。', en: 'Match not found.', ja: '本番の日程が見つかりません。' },
  "今天面试": { 'zh-CN': '今天比赛', en: 'Match today', ja: '今日が本番' },
  "{0} 天后面试": { 'zh-CN': '{0} 天后比赛', en: 'Match in {0} days', ja: '本番まで{0}日' },
  "面试": { 'zh-CN': '比赛', en: 'Match', ja: '本番' },

  // Tournament lists (the company tab)
  "要练的题放在「企业」里这家公司的清单上；新公司会自动建一张空清单。": { 'zh-CN': '要练的题放在「赛事」里这场赛事的清单上；新赛事会自动建一张空清单。', en: "Questions live on this tournament's list under Tournaments; a new tournament starts with an empty list.", ja: '練習する質問は「大会」タブの大会別リストで管理します。新しい大会には空のリストが自動で作られます。' },
  "每家公司一张清单：可以用原题，也可以写本公司版回答。": { 'zh-CN': '每场赛事一张清单：可以用原题，也可以写赛事版回答。', en: 'One list per tournament: use the shared answer or write a version for that tournament.', ja: '大会ごとにリストを作り、共通の回答か大会用の回答で練習できます。' },
  "新建企业": { 'zh-CN': '新建赛事', en: 'New tournament', ja: '大会を追加' },
  "还没有企业清单。添加面试时填的公司也会出现在这里。": { 'zh-CN': '还没有赛事清单。添加比赛时填的赛事也会出现在这里。', en: 'No tournament lists yet. Tournaments you add matches for appear here too.', ja: '大会のリストはまだありません。本番の日程を追加すると、その大会もここに表示されます。' },
  "旧的题号模板可以转成企业清单，进度保留。": { 'zh-CN': '旧的题号模板可以转成赛事清单，进度保留。', en: 'Old code templates can become tournament lists; progress is kept.', ja: '以前のテンプレートは、進捗を残したまま大会のリストに変換できます。' },
  "把模板转成企业清单": { 'zh-CN': '把模板转成赛事清单', en: 'Turn a template into a tournament list', ja: 'テンプレートを大会のリストに変換' },
  "已归档企业（{0}）": { 'zh-CN': '已归档赛事（{0}）', en: 'Archived tournaments ({0})', ja: 'アーカイブ済みの大会（{0}）' },
  "从这家公司的清单移出？题目和练习记录都会保留。": { 'zh-CN': '从这场赛事的清单移出？题目和练习记录都会保留。', en: "Remove from this tournament's list? The question and its practice history stay.", ja: 'この大会のリストから外しますか？質問と練習記録は残ります。' },
  "返回企业列表": { 'zh-CN': '返回赛事列表', en: 'Back to tournaments', ja: '大会一覧に戻る' },
  "归档这家公司？清单和练习记录都会保留。": { 'zh-CN': '归档这场赛事？清单和练习记录都会保留。', en: 'Archive this tournament? Its list and practice history stay.', ja: 'この大会をアーカイブしますか？リストと練習記録は残ります。' },
  "清单还是空的。点「添加题目」从题库里挑，或者新建这家公司专属的题。": { 'zh-CN': '清单还是空的。点「添加题目」从题库里挑，或者新建这场赛事专属的题。', en: 'The list is empty. Use Add questions to pick from your banks or write a question only this tournament asks.', ja: 'リストはまだ空です。「質問を追加」から質問セットで選ぶか、この大会専用の質問を作成してください。' },
  "改回通用回答？本公司版的内容和练习记录会保留，之后可以再改回来。": { 'zh-CN': '改回通用回答？赛事版的内容和练习记录会保留，之后可以再改回来。', en: 'Switch back to the shared answer? The tournament version and its history stay, and you can switch again later.', ja: '共通の回答に戻しますか？大会用の回答と練習記録は残るので、あとで元に戻せます。' },
  "改用本公司版": { 'zh-CN': '改用赛事版', en: 'Use tournament version', ja: '大会用の回答にする' },
  "只有这家公司会问的题，放在「{0}｜专属」分类里。": { 'zh-CN': '只有这场赛事会出的题，放在「{0}｜赛事专属」分类里。', en: 'Questions only this tournament asks go in the category “{0}｜Own”.', ja: 'この大会だけで出る質問は「{0}｜大会専用」カテゴリに入ります。' },
  "企业题库里的题加进来后，会自动用本公司版回答，原来的回答不受影响。": { 'zh-CN': '赛事题库里的题加进来后，会自动用赛事版回答，原来的回答不受影响。', en: 'Questions from the tournament bank get a tournament version of the answer; the original answer is untouched.', ja: '大会用の質問セットから追加すると、自動で大会用の回答になります。元の回答は変わりません。' },
  "其中这些题在已归档的分类里，分类保持归档，只在这家公司的清单里显示：{0}": { 'zh-CN': '其中这些题在已归档的分类里，分类保持归档，只在这场赛事的清单里显示：{0}', en: "These are in archived categories, which stay archived; they show only on this tournament's list: {0}", ja: '次の質問はアーカイブ済みのカテゴリにあります。カテゴリはアーカイブのまま、この大会のリストにだけ表示します：{0}' },
  "企业名称": { 'zh-CN': '赛事名称', en: 'Tournament name', ja: '大会名' },
  "本公司版": { 'zh-CN': '赛事版', en: 'Tournament version', ja: '大会用' },
  "专属": { 'zh-CN': '赛事专属', en: 'Own', ja: '大会専用' },
  "企业": { 'zh-CN': '赛事', en: 'Tournaments', ja: '大会' },
  "已转成企业清单": { 'zh-CN': '已转成赛事清单', en: 'Converted to a tournament list', ja: '大会のリストに変換しました' },
  "重命名企业": { 'zh-CN': '重命名赛事', en: 'Rename tournament', ja: '大会名を変更' },
  "企业题库": { 'zh-CN': '赛事题库', en: 'Tournament bank', ja: '大会用の質問セット' },
  "企业专用题库": { 'zh-CN': '赛事专用题库', en: 'Tournament question bank', ja: '大会専用の質問セット' },
  "新建专属题": { 'zh-CN': '新建赛事专属题', en: 'New own question', ja: '大会専用の質問を作成' },
  "找不到企业。": { 'zh-CN': '找不到赛事。', en: 'Tournament not found.', ja: '大会が見つかりません。' },
  "已有同名企业（包含已归档企业）。": { 'zh-CN': '已有同名赛事（包含已归档赛事）。', en: 'A tournament with this name already exists (including archived ones).', ja: '同じ名前の大会がすでにあります（アーカイブ済みを含む）。' },
  "这家企业的专属大类已归档，请先恢复。": { 'zh-CN': '这场赛事的专属大类已归档，请先恢复。', en: "This tournament's own category is archived. Restore it first.", ja: 'この大会専用のカテゴリはアーカイブされています。先に復元してください。' },
  "这道题不在企业清单里。": { 'zh-CN': '这道题不在赛事清单里。', en: 'This question is not on the tournament list.', ja: 'この質問は大会のリストにありません。' },
  "找不到本公司版。": { 'zh-CN': '找不到赛事版。', en: 'The tournament version was not found.', ja: '大会用の回答が見つかりません。' },
  "本公司版已改回通用回答，请刷新。": { 'zh-CN': '赛事版已改回通用回答，请刷新。', en: 'The tournament version was switched back to the shared answer. Please refresh.', ja: '大会用の回答は共通の回答に戻されています。再読み込みしてください。' },

  // Activity roulette presets and the Files sample list
  "投递公司": { 'zh-CN': '收集新题目', en: 'Collect new questions', ja: '新しい問題を集める' },
  "面试日语练习": { 'zh-CN': '抢答练习', en: 'Buzzer practice', ja: 'クイズの早押し練習' },
  "网测": { 'zh-CN': '模拟小测', en: 'Mock quiz', ja: '模擬テスト' },
  "求职进度表.xlsx": { 'zh-CN': '问答成绩表.xlsx', en: 'Quiz scores.xlsx', ja: 'クイズの成績表.xlsx' },
  "求职": { 'zh-CN': '冷知识', en: 'Trivia', ja: '雑学' },
};
