// Fictional data for the company demo, rebuilt every day relative to "today".
// Everything here is invented: a trivia-quiz study bank, its practice history and the tournaments (marked 架空).
import { addDays, normalized, studyDay } from '../practice/domain.ts';
import { todayJst } from '../morning-brief/server/jst-date.ts';

export type SeedStatement = { sql: string; values: (string | number | null)[] };

type Item = { code: string; prompt: string; type?: string; outline: string; script?: string; starred?: boolean };
type Group = { id: string; name: string; items: Item[] };

// Question types are free text, written as quiz styles so they read the same in every export.
const RECALL = '一問一答', CHOICE = '選択問題', TRICK = 'ひっかけ問題', REASONING = '推理・連想';

export const demoGroups: Group[] = [
  { id: 'demo-group-space', name: '宇宙', items: [
    { code: 'A01', prompt: '太陽系でいちばん大きな惑星は何ですか。', type: RECALL, starred: true,
      outline: '答え：木星\n直径は地球の約11倍\n主に水素とヘリウムのガスでできている\n大赤斑という巨大な嵐がある',
      script: '答えは木星です。\n\n直径は地球の約11倍もあり、主に水素とヘリウムのガスでできています。\n\n表面には「大赤斑」と呼ばれる巨大な嵐があり、地球がすっぽり入るほどの大きさです。' },
    { code: 'A02', prompt: '月は地球のまわりを約何日で一周しますか。', type: CHOICE, starred: true,
      outline: '答え：約27.3日\n満ち欠けの周期（約29.5日）とは別\n地球も太陽のまわりを動いているので差が出る',
      script: '答えは約27.3日です。\n\n一方、新月から次の新月までの満ち欠けの周期は約29.5日です。\n\n月が一周するあいだに地球も太陽のまわりを進むため、同じ形に戻るまで少し長くかかります。' },
    { code: 'A03', prompt: '「夜空でいちばん明るい恒星は北極星である」。正しいですか。', type: TRICK,
      outline: '答え：間違い\nいちばん明るい恒星はシリウス（おおいぬ座）\n北極星は真北にあってほとんど動かないことで有名\n明るさは2等星ほど' },
    { code: 'A04', prompt: 'もし月がなくなったら、地球ではどんな変化が起きると考えられますか。', type: REASONING,
      outline: '潮の満ち引きが小さくなる（太陽の分は残る）\n地軸の傾きが不安定になるおそれ\n月明かりのない、暗い夜になる' },
  ] },
  { id: 'demo-group-animals', name: '動物', items: [
    { code: 'B01', prompt: 'キリンの首の骨の数は、人間と比べて多いですか、少ないですか。', type: CHOICE, starred: true,
      outline: '答え：同じ（7個）\nほとんどの哺乳類は首の骨が7個\nキリンは1個1個がとても長い',
      script: '答えは「同じ」です。\n\nキリンも人間も、首の骨は7個です。ほとんどの哺乳類で、首の骨の数は7個と決まっています。\n\nキリンの首が長いのは、骨の数が多いからではなく、1個1個の骨がとても長いからです。' },
    { code: 'B02', prompt: '「ジャイアントパンダは食肉目（ネコ目）の仲間である」。正しいですか。', type: TRICK,
      outline: '答え：正しい\n分類上はクマ科で、食肉目に入る\n実際に食べているのはほとんどが竹\n「偽の親指」で竹をつかむ' },
    { code: 'B03', prompt: 'タコの心臓はいくつありますか。', type: RECALL,
      outline: '答え：3つ\nえら用に2つ、全身用に1つ\n血は青い（銅を含む色素のため）' },
    { code: 'B04', prompt: '野生のペンギンが暮らしているのは、北極と南極のどちら側ですか。', type: CHOICE,
      outline: '答え：南極側（南半球）\n北極には野生のペンギンはいない\nガラパゴスペンギンは赤道近くにも住む' },
  ] },
  { id: 'demo-group-japan', name: '日本の文化', items: [
    { code: 'C01', prompt: '日本でいちばん高い山は富士山です。では、2番目に高い山はどこですか。', type: RECALL, starred: true,
      outline: '答え：北岳（山梨県）\n標高は3,193m\n南アルプスにある',
      script: '答えは山梨県の北岳です。\n\n標高は3,193メートルで、南アルプスにあります。\n\n富士山（3,776メートル）ほど有名ではありませんが、高山植物が豊かな山として知られています。' },
    { code: 'C02', prompt: '「和食」がユネスコの無形文化遺産に登録されたのは何年ですか。', type: RECALL,
      outline: '答え：2013年\n正式名は「和食；日本人の伝統的な食文化」\n季節感や年中行事とのつながりが評価された' },
    { code: 'C03', prompt: '「節分に豆をまくのは、鬼を家に招き入れるためである」。正しいですか。', type: TRICK,
      outline: '答え：間違い\n「鬼は外、福は内」で鬼を追い払い、福を呼ぶ\n年の数（または一つ多く）豆を食べる地域も多い' },
    { code: 'C04', prompt: '「いただきます」には、どんな気持ちが込められていると言われますか。', type: REASONING,
      outline: '食材の命をいただくことへの感謝\n作ってくれた人、育ててくれた人への感謝\n食事を始める合図' },
  ] },
  { id: 'demo-group-world', name: '世界と地理', items: [
    { code: 'D01', prompt: 'オーストラリアの首都はどこですか。', type: RECALL, starred: true,
      outline: '答え：キャンベラ\nシドニーやメルボルンではない\n首都にするために計画的につくられた都市',
      script: '答えはキャンベラです。\n\nシドニーやメルボルンと答えたくなりますが、首都はキャンベラです。\n\n2つの大都市が首都の座を争ったため、その間に新しく計画してつくられた都市です。' },
    { code: 'D02', prompt: '世界でいちばん面積が小さい国はどこですか。', type: RECALL,
      outline: '答え：バチカン市国\n面積は1平方キロメートルにも満たない\nイタリアのローマ市内にある' },
    { code: 'D03', prompt: '「世界でいちばん人口が多い国は中国である」。今も正しいですか。', type: TRICK,
      outline: '答え：今は違うとされる\n国連の推計では、2023年にインドが中国を上回った\n数字は推計で、年によって変わる' },
    { code: 'D04', prompt: '日本と時差が少ない国と大きい国、旅行するならどちらが楽だと思いますか。', type: REASONING,
      outline: '時差が少ないほど体が慣れやすい\n東向きの移動は時差ぼけになりやすいと言われる\n到着後は日光を浴びて体内時計を合わせる' },
  ] },
  { id: 'demo-group-food', name: '食べもの', items: [
    { code: 'E01', prompt: 'トマトは野菜ですか、果物ですか。', type: CHOICE,
      outline: '答え：日本の農林水産省の分類では野菜\n植物学的には「果実」にあたる\n立場によって答えが変わる問題' },
    { code: 'E02', prompt: 'わさびを食べたときのツーンとする辛さは、主にどこで感じますか。', type: CHOICE,
      outline: '答え：鼻\n辛みの成分が揮発して鼻に抜ける\n唐辛子の辛さは主に舌で感じる' },
  ] },
  { id: 'demo-group-drill', name: '早押しドリル', items: [
    { code: 'F01', prompt: '1年でいちばん昼の時間が長い日を何と言いますか。', outline: '夏至（北半球では6月21日ごろ）' },
    { code: 'F02', prompt: '富士山がまたがっている2つの県はどこですか。', outline: '静岡県と山梨県' },
    { code: 'F03', prompt: '「猫に小判」とは、どういう意味ですか。', outline: '価値の分からない人に貴重なものを与えても役に立たない' },
    { code: 'F04', prompt: '日本では、虹は何色と言われることが多いですか。', outline: '7色（赤・橙・黄・緑・青・藍・紫）' },
  ] },
];

/** Practice history per question code: one rating per entry, d = days before today. */
const history: Record<string, [d: number, rating: 'fluent' | 'shaky' | 'unknown', note?: string][]> = {
  A01: [[9, 'shaky', '説明が長くなった'], [8, 'fluent'], [6, 'fluent'], [4, 'fluent'], [2, 'fluent'], [0, 'fluent', '大赤斑まで言えた']],
  A02: [[8, 'shaky'], [6, 'fluent'], [3, 'fluent'], [1, 'fluent', '29.5日との違いも説明できた']],
  A03: [[7, 'unknown', 'シリウスの名前が出てこない'], [5, 'shaky'], [2, 'shaky']],
  A04: [[4, 'fluent'], [1, 'shaky']],
  B01: [[9, 'shaky'], [7, 'fluent'], [5, 'fluent'], [3, 'fluent'], [1, 'fluent'], [0, 'fluent']],
  B02: [[6, 'shaky', '分類と食べ物を分けて考える'], [2, 'fluent']],
  B03: [[5, 'unknown'], [3, 'shaky']],
  B04: [[4, 'shaky']],
  C01: [[8, 'shaky', '標高の数字を覚える'], [6, 'shaky'], [4, 'fluent'], [2, 'fluent'], [0, 'shaky', '3,193mが出てこなかった']],
  C02: [[3, 'fluent']],
  C03: [[5, 'unknown', '問題文を最後まで聞く'], [2, 'unknown'], [0, 'shaky']],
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

const salmonMarkdown = '## 材料\n\n- 生鮭 2切れ\n- キャベツ 1/4個\n- 玉ねぎ 1/2個\n- 味噌・みりん 各大さじ2\n\n## 作り方\n\n1. 鮭と野菜をフライパンに並べる。\n2. 混ぜた味噌だれをかけ、ふたをして10分蒸し焼きにする。';
const candidates = (offset: number) => [
  { title: ['鶏むね肉の塩レモン炒め', '鮭のちゃんちゃん焼き', '麻婆豆腐'][offset % 3], cuisine: '和食', minutes: 20, difficulty: '簡単', reason: '（デモ用のサンプル提案です）たんぱく質がとりやすく、平日の夕食に向いています。', recipeId: offset % 3 === 0 ? 'demo-recipe-1' : undefined, markdown: offset % 3 === 1 ? salmonMarkdown : undefined },
  { title: '豚肉と白菜のうま煮', cuisine: '中華', minutes: 25, difficulty: '普通', reason: '（デモ用のサンプル提案です）旬の白菜を使った、体が温まる一品です。', recipeId: 'demo-recipe-4' },
  { title: '野菜たっぷりミネストローネ', cuisine: '洋食', minutes: 30, difficulty: '簡単', reason: '（デモ用のサンプル提案です）作り置きができ、翌日の朝食にも使えます。',
    markdown: '## 材料\n\n- トマト缶 1缶\n- 玉ねぎ・にんじん・キャベツ 適量\n- コンソメ 1個\n\n## 作り方\n\n1. 野菜を角切りにして炒める。\n2. トマト缶と水、コンソメを入れて20分煮る。' },
].map(item => Object.fromEntries(Object.entries({ ...item, markdown: item.markdown ?? recipes.find(recipe => recipe.title === item.title)?.markdown }).filter(([, value]) => value !== undefined)));

const studyItems: [id: string, title: string, type: 'work' | 'study' | 'relax', minutes: number][] = [
  ['demo-study-cards', '問題カードを作る', 'work', 60], ['demo-study-buzzer', 'クイズの早押し練習', 'study', 45],
  ['demo-study-capitals', '世界の首都を覚える', 'study', 40], ['demo-study-stars', '星座の図鑑を読む', 'work', 90],
  ['demo-study-walk', '散歩', 'relax', 15], ['demo-study-tea', 'お茶を淹れる', 'relax', 10],
];
const studySuggestions: [id: string, title: string, type: 'work' | 'study' | 'relax', minutes: number][] = [
  ['demo-suggest-museum', '博物館のサイトを見て回る', 'work', 45], ['demo-suggest-proverbs', 'ことわざを覚える', 'study', 30],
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
  'demo_guestbook_salt', // Not demo_guestbook: visitors' letters outlive the daily reset.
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
  add('INSERT INTO practice_sets (id,name,created_at) VALUES (?,?,?)', 'demo-set', '雑学クイズ', addDays(day, -30) + 'T00:00:00.000Z');
  // The bank for tournament-only questions, named here so the app never creates one with its built-in (Chinese) name.
  add('INSERT INTO practice_sets (id,name,created_at) VALUES (?,?,?)', 'demo-tournament-set', '大会専用の質問セット', addDays(day, -30) + 'T00:00:01.000Z');
  add("INSERT INTO practice_settings (key,value) VALUES ('company_set_id',?)", 'demo-tournament-set');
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
    ['demo-plan-yesterday', -1, '世界の首都を声に出して確認', 'D01\nD02', 1],
    ['demo-plan-today-1', 0, '宇宙と動物の定番を仕上げる', 'A01\nA02\nB01', 0],
    ['demo-plan-today-2', 0, 'ひっかけ問題に強くなる', 'A03\nC03', 0],
    ['demo-plan-tomorrow', 1, '食べものクイズを2問おさらい', 'E01\nE02', 0],
  ];
  for (const [id, offset, title, source, done] of plans) add('INSERT INTO practice_plans (id,day,title,group_ids,source,done,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)', id, addDays(day, offset), title, '[]', source, done, iso, iso);
  // Quiz tournaments use the schedule tables; each becomes a tournament list on the first read.
  const tournaments: [id: string, name: string, round: string, offset: number, source: string, note: string][] = [
    ['demo-tournament-1', 'ほしぞらクイズカップ', '予選', 3, 'A01\nA02\nA03\nA04', '※架空の大会です。テーマは宇宙、オンラインで30分。'],
    ['demo-tournament-2', 'どうぶつ博士選手権', '準決勝', 8, 'B01\nB02\nB03\nB04', '※架空の大会です。動物の豆知識を会場で早押し。'],
    ['demo-tournament-3', 'にっぽん文化オープン', '決勝', 15, 'C01\nC02\nC03\nC04\nD01', '※架空の大会です。日本の文化と地理、筆記と早押しの2部構成。'],
  ];
  for (const [id, name, round, offset, source, note] of tournaments) add('INSERT INTO practice_interviews (id,company,stage,day,source,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)', id, name, round, addDays(day, offset), source, note, iso, iso);
  add('INSERT INTO practice_templates (id,name,source,created_at,updated_at) VALUES (?,?,?,?,?)', 'demo-template-1', '宇宙の定番', 'A01\nA02\nA03\nA04', iso, iso);
  add('INSERT INTO practice_templates (id,name,source,created_at,updated_at) VALUES (?,?,?,?,?)', 'demo-template-2', 'ひっかけ問題セット', 'A03\nB02\nC03\nD03', iso, iso);

  // Activity roulette.
  studyItems.forEach(([id, title, type, minutes], index) => add('INSERT INTO study_items (id,title,activity_type,planned_duration_minutes,enabled,sort_order,created_at,updated_at) VALUES (?,?,?,?,1,?,?,?)', id, title, type, minutes, index, iso, iso));
  studySuggestions.forEach(([id, title, type, minutes], index) => add('INSERT INTO study_suggestions (id,title,activity_type,planned_duration_minutes,sort_order) VALUES (?,?,?,?,?)', id, title, type, minutes, index));
  add('INSERT INTO study_settings (id,updated_at) VALUES (1,?)', iso);
  add('INSERT INTO study_session_state (id,updated_at,day_started_at) VALUES (1,?,?)', iso, iso);
  add('INSERT INTO study_daily_budgets (activity_id,local_date,total_minutes,completed_seconds,updated_at) VALUES (?,?,?,?,?)', 'demo-study-buzzer', calendarDay, 45, 25 * 60, iso);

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
