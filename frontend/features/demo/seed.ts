// Fictional data for the company demo, rebuilt every day relative to "today".
// Everything here is invented: the person, the experiences and the companies (marked 架空).
import { addDays, normalized, studyDay } from '../practice/domain.ts';
import { todayJst } from '../morning-brief/server/jst-date.ts';

export type SeedStatement = { sql: string; values: (string | number | null)[] };

type Item = { code: string; prompt: string; type?: string; outline: string; script?: string; starred?: boolean };
type Group = { id: string; name: string; items: Item[] };

// Question types use the app's built-in values, so each interface language shows its own label.
const EXPERIENCE = '经历行动型', CHOICE = '判断选择型', PRESSURE = '质询压力型', HYPOTHESIS = '观点假设型';

export const demoGroups: Group[] = [
  { id: 'demo-group-intro', name: '自己紹介・自己PR', items: [
    { code: 'A01', prompt: '1分程度で自己紹介をお願いします。', starred: true,
      outline: '大学院・研究テーマ（倉庫の作業経路）\n強み：仕組みで課題を解決する\nカフェの新人教育マニュアル\n入社後に活かしたいこと',
      script: '〇〇大学大学院 情報科学研究科の修士2年、デモ太郎と申します。研究では、物流倉庫でのピッキング作業の経路を最適化し、作業時間を短くする方法を検討しています。\n\nアルバイト先のカフェでは、新人教育のマニュアルを作り直し、独り立ちまでの期間を3週間から2週間に短縮しました。\n\n貴社では、現場の課題を丁寧に聞き取り、仕組みで解決するエンジニアとして貢献したいと考えています。本日はよろしくお願いいたします。' },
    { code: 'A02', prompt: 'あなたの強みを教えてください。', type: EXPERIENCE, starred: true,
      outline: '結論：課題を仕組みで解決する力\nカフェの新人教育マニュアル\n教育期間 3週間→2週間\n再現性：研究でも同じ進め方',
      script: '私の強みは、目の前の課題を仕組みで解決できることです。\n\nアルバイト先のカフェでは、新人が覚えることが多く、教える人によって内容がばらばらでした。そこで先輩10名に聞き取りを行い、業務を「最初の1週間で覚えること」と「慣れてから覚えること」に分けたマニュアルを作りました。\n\nその結果、新人が独り立ちするまでの期間が3週間から2週間に短くなりました。仕事でも、関係者の声を集めて仕組みに落とし込むことで貢献したいです。' },
    { code: 'A03', prompt: 'あなたの弱みは何ですか。', type: PRESSURE,
      outline: '慎重すぎて着手が遅れることがある\n対策：期限を細かく区切り、早めに相談\n改善例：研究の中間発表で前倒し提出' },
    { code: 'A04', prompt: '周りからはどんな人だと言われますか。',
      outline: '「話しやすい調整役」\n根拠：学園祭実行委員で部署間の連絡役\n自分の意識：相手の立場で考える' },
  ] },
  { id: 'demo-group-gakuchika', name: 'ガクチカ', items: [
    { code: 'B01', prompt: '学生時代に最も力を入れたことは何ですか。', type: EXPERIENCE, starred: true,
      outline: '学園祭実行委員会の受付改善\n課題：入場待ち最大40分\n工夫：事前登録フォームとQRコード受付\n結果：待ち時間を10分以内に',
      script: '学園祭実行委員会で、来場者受付の改善に力を入れました。\n\n前年は受付が紙の名簿だったため、ピーク時には最大40分の待ち時間が発生していました。私は事前登録フォームとQRコードでの受付を提案し、委員5名でテスト運用を3回重ねました。\n\n当日は待ち時間を10分以内に抑えられ、来場者アンケートの満足度も前年より上がりました。新しい仕組みを周囲と一緒に定着させる大切さを学びました。' },
    { code: 'B02', prompt: 'その取り組みで一番苦労したことは何ですか。', type: EXPERIENCE,
      outline: '紙の受付に慣れた先輩の反対\n小さく試して数字で示した\n不安点をFAQにまとめた' },
    { code: 'B03', prompt: 'チームで意見が対立したとき、どのように対応しましたか。', type: CHOICE,
      outline: '結論：目的に立ち返って判断基準をそろえた\n例：受付方式をめぐる対立\n双方の案を比較表にした' },
    { code: 'B04', prompt: '失敗した経験と、そこから学んだことを教えてください。', type: PRESSURE,
      outline: '研究の実験計画が甘く、データを取り直した\n原因：前提の確認不足\n学び：最初にレビューを依頼する' },
  ] },
  { id: 'demo-group-research', name: '研究', items: [
    { code: 'C01', prompt: '研究内容を専門外の人にも分かるように説明してください。', starred: true,
      outline: '倉庫で商品を集める「ピッキング」\n歩く距離が作業時間の大半\n注文の組み合わせから回る順番を計算\nシミュレーションで歩行距離 約15%短縮',
      script: '物流倉庫では、注文された商品を棚から集める「ピッキング」という作業があり、その時間の大半は歩いている時間です。\n\n私の研究では、注文の組み合わせから効率のよい回り方を計算する方法を作り、シミュレーションで比べました。その結果、従来の方法より歩く距離を約15%短くできました。\n\n現在は、実際の倉庫に近い条件でも効果が出るかを検証しています。' },
    { code: 'C02', prompt: 'なぜその研究テーマを選んだのですか。', type: CHOICE,
      outline: 'アルバイトで物流センターの短期勤務\n現場の非効率を実感\n情報技術で現場を楽にしたい' },
    { code: 'C03', prompt: '実験の条件が限られていて、結果に偏りがあるのではありませんか。', type: PRESSURE,
      outline: 'まず限界を認める：条件は3パターンのみ\n理由：公開データの制約\n対策：条件を増やした追加検証を進行中' },
    { code: 'C04', prompt: '研究で得た力を、仕事でどう活かしますか。', type: HYPOTHESIS,
      outline: '仮説→検証→改善のサイクル\n数字で効果を示す習慣\nお客様への提案に活かす' },
  ] },
  { id: 'demo-group-motivation', name: '志望動機・キャリア', items: [
    { code: 'D01', prompt: '当社を志望する理由を教えてください。', starred: true,
      outline: '業界：現場の課題をITで解決したい\n企業の特徴：現場に入り込む開発スタイル\n自分の経験との接点：受付改善・研究' },
    { code: 'D02', prompt: 'IT業界を選んだ理由は何ですか。', type: CHOICE,
      outline: '仕組みで多くの人を助けられる\n受付改善での実感\n他業界と比べた理由' },
    { code: 'D03', prompt: '5年後、10年後にどうなっていたいですか。', type: HYPOTHESIS,
      outline: '5年後：要件定義から任されるエンジニア\n10年後：チームを率いて現場改善を提案\nそのための学習計画' },
    { code: 'D04', prompt: '他社の選考状況を教えてください。', type: PRESSURE,
      outline: '正直に、ただし社名は必要な範囲で\n軸が一貫していることを伝える\n貴社が第一志望である理由' },
  ] },
  { id: 'demo-group-questions', name: '逆質問', items: [
    { code: 'E01', prompt: '最後に何か質問はありますか。',
      outline: '若手が最初に任される仕事\n活躍している社員の共通点\nチームでの技術共有の方法' },
    { code: 'E02', prompt: '入社後の研修や配属について質問する', type: HYPOTHESIS,
      outline: '研修期間と内容\n配属の決まり方\n入社前に学んでおくべきこと' },
  ] },
  { id: 'demo-group-drill', name: '即答ドリル', items: [
    { code: 'F01', prompt: '最近気になったニュースは何ですか。', outline: '結論→理由→自分の考え（30秒）' },
    { code: 'F02', prompt: 'ストレス解消法を教えてください。', outline: '週末の散歩と写真\n切り替えの工夫' },
    { code: 'F03', prompt: 'チームではどんな役割を担うことが多いですか。', outline: '調整役\n具体例を一つ' },
    { code: 'F04', prompt: '休日は何をして過ごしていますか。', outline: '写真散歩\n自炊\n学びにつながる点' },
  ] },
];

/** Practice history per question code: one rating per entry, d = days before today. */
const history: Record<string, [d: number, rating: 'fluent' | 'shaky' | 'unknown', note?: string][]> = {
  A01: [[9, 'shaky', '結論までが長い'], [8, 'fluent'], [6, 'fluent'], [4, 'fluent'], [2, 'fluent'], [0, 'fluent', '時間内に話せた']],
  A02: [[8, 'shaky'], [6, 'fluent'], [3, 'fluent'], [1, 'fluent', '数字を入れて話せた']],
  A03: [[7, 'unknown', '対策の具体例が出てこない'], [5, 'shaky'], [2, 'shaky']],
  A04: [[4, 'fluent'], [1, 'shaky']],
  B01: [[9, 'shaky'], [7, 'fluent'], [5, 'fluent'], [3, 'fluent'], [1, 'fluent'], [0, 'fluent']],
  B02: [[6, 'shaky', '反対意見への対応を具体的に'], [2, 'fluent']],
  B03: [[5, 'unknown'], [3, 'shaky']],
  B04: [[4, 'shaky']],
  C01: [[8, 'shaky', '専門用語を減らす'], [6, 'shaky'], [4, 'fluent'], [2, 'fluent'], [0, 'shaky', '15%の根拠を一言で']],
  C02: [[3, 'fluent']],
  C03: [[5, 'unknown', '限界を認める一言から'], [2, 'unknown'], [0, 'shaky']],
  D01: [[7, 'shaky'], [4, 'shaky'], [1, 'fluent']],
  D02: [[6, 'fluent'], [2, 'fluent']],
  D03: [[3, 'shaky']],
  E01: [[2, 'fluent']],
  F01: [[1, 'shaky']],
  F02: [[1, 'fluent']],
};

const recipes = [
  { id: 'demo-recipe-1', title: '鶏むね肉の塩レモン炒め', category: '主菜', tags: ['鶏肉', '時短'], minutes: 20, difficulty: '簡単', servings: '2人分',
    markdown: '## 材料\n\n- 鶏むね肉 1枚\n- ブロッコリー 1/2株\n- レモン汁 大さじ1\n- 塩・こしょう 少々\n\n## 作り方\n\n1. 鶏むね肉をそぎ切りにして片栗粉をまぶす。\n2. フライパンで焼き、ブロッコリーを加えて炒める。\n3. 塩・こしょう・レモン汁で味を調える。\n\n## 次回の改善\n\n- にんにくを少し足す' },
  { id: 'demo-recipe-2', title: '豆腐とわかめの味噌汁', category: '汁物', tags: ['和食', '定番'], minutes: 10, difficulty: '簡単', servings: '2人分',
    markdown: '## 材料\n\n- 豆腐 1/2丁\n- 乾燥わかめ 小さじ2\n- だし 400ml\n- 味噌 大さじ2\n\n## 作り方\n\n1. だしを温め、豆腐とわかめを入れる。\n2. 火を止めて味噌を溶く。' },
  { id: 'demo-recipe-3', title: '鮭ときのこの炊き込みご飯', category: '主食', tags: ['魚', '作り置き'], minutes: 60, difficulty: '普通', servings: '3合',
    markdown: '## 材料\n\n- 米 3合\n- 塩鮭 2切れ\n- しめじ 1パック\n- しょうゆ・みりん 各大さじ2\n\n## 作り方\n\n1. 米を研ぎ、調味料と水を合わせる。\n2. 鮭ときのこをのせて炊く。\n3. 鮭をほぐして混ぜる。' },
  { id: 'demo-recipe-4', title: '豚肉と白菜のうま煮', category: '主菜', tags: ['豚肉', '冬'], minutes: 25, difficulty: '普通', servings: '2人分',
    markdown: '## 材料\n\n- 豚こま肉 200g\n- 白菜 1/8個\n- 鶏がらスープ 200ml\n- 片栗粉 小さじ2\n\n## 作り方\n\n1. 豚肉を炒め、白菜を加える。\n2. スープで煮て、水溶き片栗粉でとろみをつける。' },
];
const categories = [['demo-cat-main', '主菜'], ['demo-cat-soup', '汁物'], ['demo-cat-rice', '主食']] as const;

const candidates = (offset: number) => [
  { title: ['鶏むね肉の塩レモン炒め', '鮭のちゃんちゃん焼き', '麻婆豆腐'][offset % 3], cuisine: '和食', minutes: 20, difficulty: '簡単', reason: '（デモ用のサンプル提案です）たんぱく質がとりやすく、平日の夕食に向いています。', recipeId: offset % 3 === 0 ? 'demo-recipe-1' : undefined },
  { title: '豚肉と白菜のうま煮', cuisine: '中華', minutes: 25, difficulty: '普通', reason: '（デモ用のサンプル提案です）旬の白菜を使った、体が温まる一品です。', recipeId: 'demo-recipe-4' },
  { title: '野菜たっぷりミネストローネ', cuisine: '洋食', minutes: 30, difficulty: '簡単', reason: '（デモ用のサンプル提案です）作り置きができ、翌日の朝食にも使えます。',
    markdown: '## 材料\n\n- トマト缶 1缶\n- 玉ねぎ・にんじん・キャベツ 適量\n- コンソメ 1個\n\n## 作り方\n\n1. 野菜を角切りにして炒める。\n2. トマト缶と水、コンソメを入れて20分煮る。' },
].map(item => Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined)));

const studyItems: [id: string, title: string, type: 'work' | 'study' | 'relax', minutes: number][] = [
  ['demo-study-es', 'エントリーシートの見直し', 'work', 60], ['demo-study-interview', '面接の音読練習', 'study', 45],
  ['demo-study-spi', 'SPI 非言語の問題演習', 'study', 40], ['demo-study-research', '研究データの整理', 'work', 90],
  ['demo-study-walk', '散歩', 'relax', 15], ['demo-study-tea', 'お茶を淹れる', 'relax', 10],
];
const studySuggestions: [id: string, title: string, type: 'work' | 'study' | 'relax', minutes: number][] = [
  ['demo-suggest-company', '企業研究', 'work', 45], ['demo-suggest-japanese', 'ビジネス日本語の練習', 'study', 30],
  ['demo-suggest-stretch', 'ストレッチ', 'relax', 10], ['demo-suggest-music', '音楽を聴く', 'relax', 15],
];

/** Tables cleared before seeding, children before parents so foreign keys stay satisfied. */
export const demoTables = [
  'practice_import_changes', 'practice_imports', 'practice_attempts', 'practice_variant_history', 'practice_variants', 'practice_company_items',
  'practice_content_history', 'practice_question_numbers', 'practice_items',
  'practice_groups', 'practice_plans', 'practice_interviews', 'practice_companies', 'practice_templates', 'practice_settings', 'practice_sets',
  'study_daily_budgets', 'study_rounds', 'study_items', 'study_suggestions', 'study_settings', 'study_session_state',
  'meal_logs', 'daily_recipe_recommendations', 'recipe_generation_runs', 'recipe_login_attempts', 'food_preferences', 'recipes', 'recipe_categories',
  'morning_brief_generation_locks', 'morning_brief_regenerations', 'morning_briefs', 'atlas_documents', 'atlas_maps',
  'notification_preferences', 'push_subscriptions', 'mcp_audit', 'mcp_tokens', 'mcp_codes', 'mcp_clients', 'private_prompts',
] as const;

export const DEMO_MARKER = 'demo_database';

/** The statements that empty the demo tables and fill them again for the day that contains `now`. */
export function demoSeedStatements(now = new Date()): SeedStatement[] {
  const out: SeedStatement[] = [], add = (sql: string, ...values: SeedStatement['values']) => out.push({ sql, values });
  const iso = now.toISOString(), day = studyDay(now), calendarDay = todayJst(now);
  for (const table of demoTables) add(`DELETE FROM ${table}`);

  // The marker lets the daily reset recognise this database; production never has it.
  add('INSERT INTO practice_settings (key,value) VALUES (?,?)', DEMO_MARKER, day);
  add("INSERT INTO practice_settings (key,value) VALUES ('daily_goal','5')");
  add('INSERT INTO practice_sets (id,name,created_at) VALUES (?,?,?)', 'demo-set', '就活 面接対策', addDays(day, -30) + 'T00:00:00.000Z');
  demoGroups.forEach((group, groupIndex) => {
    add('INSERT INTO practice_groups (id,set_id,name,name_key,sort_order) VALUES (?,?,?,?,?)', group.id, 'demo-set', group.name, normalized(group.name), groupIndex);
    group.items.forEach((item, itemIndex) => add(
      'INSERT INTO practice_items (id,group_id,prompt,prompt_key,outline,question_type,code,script,reference_url,sort_order,starred) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      `demo-item-${item.code}`, group.id, item.prompt, normalized(item.prompt), item.outline, item.type ?? '', item.code, item.script ?? '', '', itemIndex, item.starred ? 1 : 0));
  });

  // Earlier days are dated in the evening (JST); today's answers fall in the hour before now.
  const attempts = Object.entries(history).flatMap(([code, entries]) => entries.map(([daysAgo, rating, note], index) => ({ code, daysAgo, rating, note: note ?? '', index })));
  attempts.sort((a, b) => b.daysAgo - a.daysAgo || a.code.localeCompare(b.code));
  attempts.forEach((attempt, position) => {
    const attemptDay = addDays(day, -attempt.daysAgo);
    const at = attempt.daysAgo ? new Date(Date.parse(`${attemptDay}T11:00:00.000Z`) + position * 120_000) : new Date(now.getTime() - (60 - position % 50) * 60_000);
    add('INSERT INTO practice_attempts (id,item_id,rating,note,study_day,created_at) VALUES (?,?,?,?,?,?)',
      `demo-attempt-${attempt.code}-${attempt.index}`, `demo-item-${attempt.code}`, attempt.rating, attempt.note, attemptDay, at.toISOString());
  });

  // Code lists use own codes; the app converts them to Q-numbers on first read.
  const plans: [id: string, offset: number, title: string, source: string, done: number][] = [
    ['demo-plan-yesterday', -1, '志望動機を声に出して確認', 'D01\nD02', 1],
    ['demo-plan-today-1', 0, '一次面接の定番を仕上げる', 'A01\nA02\nB01', 0],
    ['demo-plan-today-2', 0, '研究の深掘り質問に備える', 'C01\nC03', 0],
    ['demo-plan-tomorrow', 1, '逆質問を3つに絞る', 'E01\nE02', 0],
  ];
  for (const [id, offset, title, source, done] of plans) add('INSERT INTO practice_plans (id,day,title,group_ids,source,done,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)', id, addDays(day, offset), title, '[]', source, done, iso, iso);
  const interviews: [id: string, company: string, stage: string, offset: number, source: string, note: string][] = [
    ['demo-interview-1', 'ハルカゼ・データラボ株式会社', '一次面接', 3, 'A01\nB01\nD01\nE01', '※架空の企業です。Webアプリ開発職、オンライン30分。'],
    ['demo-interview-2', 'ミナモ精機株式会社', '二次面接', 8, 'C01\nC03\nD02\nB03', '※架空の企業です。生産管理システムの社内SE、対面45分。'],
    ['demo-interview-3', 'ツムギ物流テック株式会社', '最終面接', 15, 'D03\nA03\nD04\nE02', '※架空の企業です。役員面接、志望度と将来像を確認。'],
  ];
  for (const [id, company, stage, offset, source, note] of interviews) add('INSERT INTO practice_interviews (id,company,stage,day,source,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)', id, company, stage, addDays(day, offset), source, note, iso, iso);
  add('INSERT INTO practice_templates (id,name,source,created_at,updated_at) VALUES (?,?,?,?,?)', 'demo-template-1', '一次面接の定番', 'A01\nA02\nB01\nD01\nE01', iso, iso);
  add('INSERT INTO practice_templates (id,name,source,created_at,updated_at) VALUES (?,?,?,?,?)', 'demo-template-2', '研究の深掘り', 'C01\nC02\nC03\nC04', iso, iso);

  // Activity roulette.
  studyItems.forEach(([id, title, type, minutes], index) => add('INSERT INTO study_items (id,title,activity_type,planned_duration_minutes,enabled,sort_order,created_at,updated_at) VALUES (?,?,?,?,1,?,?,?)', id, title, type, minutes, index, iso, iso));
  studySuggestions.forEach(([id, title, type, minutes], index) => add('INSERT INTO study_suggestions (id,title,activity_type,planned_duration_minutes,sort_order) VALUES (?,?,?,?,?)', id, title, type, minutes, index));
  add('INSERT INTO study_settings (id,updated_at) VALUES (1,?)', iso);
  add('INSERT INTO study_session_state (id,updated_at,day_started_at) VALUES (1,?,?)', iso, iso);
  add('INSERT INTO study_daily_budgets (activity_id,local_date,total_minutes,completed_seconds,updated_at) VALUES (?,?,?,?,?)', 'demo-study-interview', calendarDay, 45, 25 * 60, iso);

  // Recipes. Daily suggestions are stored for today and tomorrow, so no AI generation is ever needed.
  for (const [id, name] of categories) add('INSERT INTO recipe_categories (id,name,created_at) VALUES (?,?,?)', id, name, iso);
  for (const recipe of recipes) add('INSERT INTO recipes (id,title,category_id,tags_json,minutes,difficulty,servings,markdown,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    recipe.id, recipe.title, categories.find(([, name]) => name === recipe.category)![0], JSON.stringify(recipe.tags), recipe.minutes, recipe.difficulty, recipe.servings, recipe.markdown, iso, iso);
  [0, 1].forEach(offset => add("INSERT INTO daily_recipe_recommendations (recommendation_date,candidates_json,selected_index,generated_at,origin,push_status) VALUES (?,?,0,?,'demo','skipped')",
    addDays(calendarDay, offset), JSON.stringify(candidates(offset)), iso));
  [[-1, '鶏むね肉の塩レモン炒め', 'demo-recipe-1', 'library', 4], [-2, '豆腐とわかめの味噌汁', 'demo-recipe-2', 'library', 5], [-3, 'カレーライス', null, 'freeform', 4]].forEach(([offset, name, recipeId, source, rating], index) =>
    add('INSERT INTO meal_logs (id,meal_date,recipe_id,meal_name,source,rating,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)', `demo-meal-${index}`, addDays(calendarDay, offset as number), recipeId as string | null, name as string, source as string, rating as number, iso, iso));

  // AI generation and push notifications stay off.
  add("INSERT INTO notification_preferences (activity,enabled) VALUES ('morning_brief',0),('daily_recipe',0)");
  return out;
}
