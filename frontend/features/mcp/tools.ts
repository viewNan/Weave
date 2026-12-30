// Practice tools for the MCP connector. They only read, add and edit: nothing here deletes, archives or bulk-changes.
import { displayCode, displayCodeList, fluentProgress, isDeepDive, parseCodeList, planGroupIds, PracticeError, questionCode, studyDay, type PracticeInterview, type PracticeItem, type PracticePlan } from '../practice/domain.ts';
import { exportMarkdown } from '../practice/export.ts';
import { importInstructions } from '../practice/import-format.ts';
import type { PracticeService } from '../practice/service.ts';
import type { CollectionEnv } from '../collection/env.ts';

type Args = Record<string, unknown>;
/** What a tool needs beyond the database: the Worker's bindings, and the site's address for links to its pages. */
export type ToolContext = { env: CollectionEnv; origin: string };
/** An answer that also carries pictures for the model to look at. */
export class PictureAnswer {
  data: unknown; pictures: { type: string; data: string }[];
  constructor(data: unknown, pictures: { type: string; data: string }[]) { this.data = data; this.pictures = pictures; }
}
export type Tool = {
  name: string; title: string; description: string; inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint?: boolean; openWorldHint: boolean };
  run(service: PracticeService, args: Args, context: ToolContext): Promise<unknown>;
};

export const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra });
export const schema = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required, additionalProperties: false });
export const read = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
export const write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const clip = (value: string, max: number) => value.length > max ? `${value.slice(0, max)}…` : value;

async function bank(service: PracticeService) {
  const { sets } = await service.dashboard();
  return service.dashboard(sets.map(set => set.id));
}
/** Finds a question by its id, its own code or its Q-number, across all sets. */
type Bank = Awaited<ReturnType<typeof bank>>;
/** A question is hidden when it or its category is archived. Archiving a category leaves the questions' own flag alone,
 *  so restoring the category brings back exactly the questions that were visible before. */
function hidden(item: PracticeItem, all: Bank) { return !!item.archived || !!all.groups.find(group => group.id === item.group_id)?.archived; }
/** Finds a question by its id, its Q-number (both unique everywhere) or its own code (unique only inside one set). */
async function findItem(service: PracticeService, ref: unknown, loaded?: Bank) {
  if (typeof ref !== 'string' || !ref.trim()) throw new PracticeError('请提供题目 id 或编号。');
  const all = loaded ?? await bank(service), key = ref.trim().toLowerCase();
  const exact = all.items.find(entry => entry.id === ref.trim()) ?? all.items.find(entry => questionCode(entry).toLowerCase() === key);
  if (exact) return { item: exact, all };
  const byCode = all.items.filter(entry => entry.code.toLowerCase() === key);
  // Prefer the visible one when an archived copy shares the code; otherwise refuse to guess.
  const candidates = byCode.length > 1 ? byCode.filter(entry => !hidden(entry, all)) : byCode;
  if (candidates.length === 1) return { item: candidates[0], all };
  if (byCode.length > 1) throw new PracticeError(`编号 ${ref} 在多个题库里都有：${byCode.map(entry => `${place(entry, all)} 的 ${questionCode(entry)}`).join('、')}。请改用 Q 编号。`, 409);
  throw new PracticeError(`找不到题目 ${ref}。`, 404);
}
function place(item: PracticeItem, all: Bank) {
  const group = all.groups.find(entry => entry.id === item.group_id);
  return `${all.sets.find(set => set.id === group?.set_id)?.name ?? ''}／${group?.name ?? ''}`;
}
function summary(item: PracticeItem, all: Bank) {
  const progress = fluentProgress(item), group = all.groups.find(entry => entry.id === item.group_id);
  return { id: item.id, code: displayCode(item), number: questionCode(item), set: all.sets.find(set => set.id === group?.set_id)?.name ?? '',
    group: group?.name ?? '', group_archived: !!group?.archived, prompt: clip(item.prompt, 200),
    type: item.question_type, deep_dive: isDeepDive(item.code), starred: !!item.starred, archived: !!item.archived,
    rating: item.current_rating, practiced: item.total_count, progress: `${progress.score}/100`, has_script: !!item.script };
}
/** Finds a company by its id or its name (case and spacing ignored). */
function findCompany(ref: unknown, all: Bank) {
  if (typeof ref !== 'string' || !ref.trim()) throw new PracticeError('请提供企业 id 或名称。');
  const key = ref.trim().replace(/\s+/gu, ' ').toLowerCase();
  const company = all.companies.find(entry => entry.id === ref.trim()) ?? all.companies.find(entry => entry.name.toLowerCase() === key);
  if (!company) throw new PracticeError(`找不到企业 ${ref}。`, 404);
  return company;
}
/** The row of a company list for one question, if the question is on the list. */
function companyRow(companyId: string, itemId: string, all: Bank) { return all.companyItems.find(row => row.company_id === companyId && row.id === itemId); }
/** Codes in a saved template or plan that no longer lead to a visible question. */
function staleCodes(source: string, all: Bank) {
  const visible = all.items.filter(item => !hidden(item, all));
  return displayCodeList(parseCodeList(source, visible).unmatched.join('\n'), all.items).split('\n').filter(Boolean);
}

export const tools: Tool[] = [
  {
    name: 'practice_drill_guide', title: '快反练习指南', annotations: read,
    description: 'Read this first for interview quick-response (面接快反) or material-reading GD (資料読み取り型GD): generation rules, weak-item calibration, exact import template and hands-off workflow.',
    inputSchema: schema({}),
    async run() {
      return {
        interview: {
          name: '面接快反', question_type: '快反',
          prompt: 'Write a realistic Japanese follow-up of 60–150 characters with 前置き + 修饰 + 转折, requiring the listener to catch the main point. Do not fabricate personal experiences.',
          outline: 'First line: 質問の核心：...\nThen active business vocabulary and sentence-ending cues (調整する、優先順位をつける、〜と考えております).',
          script: 'Strict short sentences: 一文一義, conclusion first, one point per sentence. Use safe polite endings such as 〜と考えております、〜でございます. Use only supplied personal facts; otherwise label a hypothetical example.',
          example: { prompt: '先ほど、チーム内で意見が分かれた際には丁寧な対話を重視するとお話しされましたが、納期が迫り、全員の合意を得る時間がない場合には、何を基準に優先順位を決めますか。',
            outline: '質問の核心：合意形成の時間がない場合の判断基準\n優先順位をつける／納期を守る／〜と考えております',
            script: '以下は仮定の回答例でございます。納期への影響を優先すると考えております。まず、必須の成果を確認いたします。次に、責任者に判断を仰ぎます。決定の理由はチームに共有いたします。' },
        },
        gd: {
          name: '資料読み取り型GD', question_type: '快反',
          prompt: 'Concise material bullet points + a teammate utterance/question. Designed for visual reading + countdown; no blind TTS needed.',
          outline: 'First line: 議論の核心・局面：...\nThen 要約/確認/推進 phrases: 要するに〜、〜という理解でよろしいでしょうか、次に〜を比較しませんか。',
          script: 'A short 30–45s response: summarize the material, confirm the current point, then advance discussion. 一文一義 and safe polite endings.',
          example: { prompt: '資料（仮想）\n- 予算：100万円\n- A案：費用80万円、準備2週間\n- B案：費用60万円、準備4週間\n仲間：来月の実施なら、費用の安いB案でよいでしょうか。',
            outline: '議論の核心・局面：費用と準備期間の比較・条件確認\n要約：B案は安い一方で準備が長い\n確認：実施日は固定でしょうか\n推進：必要な準備期間を比較しませんか',
            script: '費用だけで決めるのは難しいと考えております。B案は20万円安い案でございます。一方、準備には4週間かかります。来月の実施日は固定という理解でよろしいでしょうか。まず、準備に使える日数を確認しませんか。その上で、実施可能な案を比較したいと考えております。A案にも予算の余裕はございます。日程と費用を分けて整理することを提案いたします。' },
        },
        calibration: 'Inspect practice_overview and practice_list_questions(status="weak") (shaky/unknown), combining question_type="快反" with status="weak" to list drill questions; practice_get_question provides full prompts, outlines and history. Reuse weak topics and vocabulary, starting with fewer modifiers and one turn; increase complexity only after observed fluent answers.',
        coaching_note_format: 'practice_record.note: 要点：<是否抓住核心>\n卡壳：<原话或卡顿处>\n替换：<更自然的商务日语短句>\n下次：<1条可执行的改进点>',
        import_template: '# 快反\nQ: <日本語の質問・資料と仲間の発言>\nTYPE: 快反\nA:\n質問の核心：<核心>\n<能動的な語彙・語尾の手掛かり>\nS:\n<一文一義・結論先行の丁寧な短文>',
        gd_outline_first_line: 'For GD replace the first A: line with 議論の核心・局面：...',
        workflow: [
          'practice_overview -> pick the existing primary set with the most visible questions (sets.questions); ask once if tied or no set exists. Never create a new set.',
          'Calibrate with practice_list_questions(status="weak"). Generate questions in the existing dedicated 快反 category (or create it through import); omit ID and CODE to avoid overwriting by identifier.',
          'practice_import(set_id, text, preview=true) -> require 0 errors AND updated=0. Only append AI-generated drill questions in the dedicated category; if updates appear, ask for confirmation. Never archive without confirmation.',
          'practice_import(set_id, identical text, preview=false) immediately after a clean append-only preview. Existing revision/conflict and archived-item checks remain in force.',
          'Refresh practice_overview to get the drill group id. Check overview.plans for an existing non-archived plan on overview.study_day that covers the drill category (group_ids includes drill_group_id) or has title="快反"; reuse it instead of creating a duplicate. Only if none exists, call practice_add_plan(day=overview.study_day, title="快反", group_ids=[drill_group_id]) for today -> report category, added/unchanged counts and plan. No manual copying.',
        ],
      };
    },
  },
  {
    name: 'practice_overview', title: '练习概览', annotations: read,
    description: 'Overview of the Weave interview-practice bank: sets, categories (groups) with ids, today\'s study day, daily goal, review plans, interviews and saved custom-practice templates. Call this first to learn ids. include_archived also lists archived categories, templates and interviews, and past interviews.',
    inputSchema: schema({ include_archived: { type: 'boolean' } }),
    async run(service, args) {
      const all = await bank(service), everything = args.include_archived === true;
      return {
        study_day: all.day, daily_goal: all.dailyGoal,
        sets: all.sets.map(set => ({ id: set.id, name: set.name, questions: all.items.filter(item => !hidden(item, all) && all.groups.some(group => group.id === item.group_id && group.set_id === set.id)).length })),
        groups: all.groups.filter(group => everything || !group.archived).map(group => ({ id: group.id, set_id: group.set_id, name: group.name, archived: !!group.archived,
          questions: all.items.filter(item => item.group_id === group.id && !item.archived).length })),
        practiced_today: all.items.filter(item => item.today_count > 0).length,
        plans: all.plans.map(plan => ({ id: plan.id, day: plan.day, title: plan.title, done: !!plan.done, group_ids: planGroupIds(plan), codes: displayCodeList(plan.source, all.items),
          missing_codes: staleCodes(plan.source, all), archived_groups: planGroupIds(plan).filter(id => !all.groups.some(group => group.id === id && !group.archived)) })),
        interviews: all.interviews.filter(entry => everything || (!entry.archived && entry.day >= all.day))
          .map(entry => ({ id: entry.id, company: entry.company, stage: entry.stage, day: entry.day, archived: !!entry.archived, note: clip(entry.note, 300), codes: displayCodeList(entry.source, all.items) })),
        templates: all.templates.filter(entry => everything || !entry.archived)
          .map(entry => ({ id: entry.id, name: entry.name, archived: !!entry.archived, codes: displayCodeList(entry.source, all.items), missing_codes: staleCodes(entry.source, all) })),
      };
    },
  },
  {
    name: 'practice_list_questions', title: '列出题目', annotations: read,
    description: 'List questions with their code, category, rating and progress. Filter by set, group, status or a search text. Long prompts are shortened; use practice_get_question for the full text.',
    inputSchema: schema({
      question_type: str('Exact question type label, e.g. 快反 (case-insensitive, trimmed).'),
      set_id: str('Only this set.'), group_id: str('Only this category.'), search: str('Text to look for in code, prompt, type, outline or script.'),
      status: { type: 'string', enum: ['all', 'starred', 'unfinished', 'weak'], description: 'weak = last rating shaky or unknown.' },
      include_archived: { type: 'boolean', description: 'Also list archived questions and questions in archived categories.' }, limit: { type: 'integer', minimum: 1, maximum: 300 }, offset: { type: 'integer', minimum: 0 },
    }),
    async run(service, args) {
      const all = await bank(service);
      const setGroups = typeof args.set_id === 'string' ? new Set(all.groups.filter(group => group.set_id === args.set_id).map(group => group.id)) : null;
      const questionType = typeof args.question_type === 'string' ? args.question_type.trim().toLowerCase() : '';
      const query = typeof args.search === 'string' ? args.search.trim().toLowerCase() : '';
      const matches = all.items.filter(item => (args.include_archived === true || !hidden(item, all))
        && (!setGroups || setGroups.has(item.group_id)) && (typeof args.group_id !== 'string' || item.group_id === args.group_id)
        && (args.status !== 'starred' || !!item.starred) && (args.status !== 'unfinished' || fluentProgress(item).status !== 'passed')
        && (args.status !== 'weak' || item.current_rating === 'shaky' || item.current_rating === 'unknown')
        && (!questionType || item.question_type.trim().toLowerCase() === questionType)
        && (!query || `${item.code}\n${questionCode(item)}\n${item.prompt}\n${item.question_type}\n${item.outline}\n${item.script}`.toLowerCase().includes(query)));
      const offset = Number(args.offset) || 0, limit = Math.min(300, Number(args.limit) || 100);
      return { total: matches.length, offset, questions: matches.slice(offset, offset + limit).map(item => summary(item, all)) };
    },
  },
  {
    name: 'practice_get_question', title: '查看题目', annotations: read,
    description: 'Full question: prompt, outline, script (model answer), reference link, and its practice history with notes, newest first.',
    inputSchema: schema({ question: str('Question id, own code (e.g. A01) or Q-number (e.g. Q0012).'), company: str('Optional company id or name: show the answer that company\'s list uses (its own version or the shared one).'), history_limit: { type: 'integer', minimum: 0, maximum: 100 } }, ['question']),
    async run(service, args) {
      const { item: shared, all } = await findItem(service, args.question);
      // With a company, the outline, script, progress and history are those of the answer that company's list uses.
      const company = args.company === undefined ? null : findCompany(args.company, all);
      const row = company ? companyRow(company.id, shared.id, all) : undefined;
      if (company && !row) throw new PracticeError(`${displayCode(shared)} 不在 ${company.name} 的清单里。`, 404);
      const item = row ?? shared;
      const history = (await service.history(item.id, row?.variant_id ?? null)).filter(entry => !entry.deleted).slice(0, Number(args.history_limit ?? 20));
      return { ...summary(item, all), ...(company ? { company: company.name, answer: row?.variant_id ? 'company' : 'shared' } : {}), prompt: item.prompt, outline: item.outline,
        script: item.script, reference_url: item.reference_url, group_id: item.group_id,
        history: history.map(entry => ({ day: entry.study_day, rating: entry.rating, note: entry.note, at: entry.created_at })) };
    },
  },
  {
    name: 'practice_record', title: '记录练习和点评', annotations: write,
    description: 'Record one practice attempt for a question with a rating and a note. Put the user\'s answer and your feedback in the note; it shows in the question\'s history on the site. Leave rating out to log practice without a rating.',
    inputSchema: schema({
      question: str('Question id, own code or Q-number.'),
      rating: { type: 'string', enum: ['fluent', 'shaky', 'unknown'], description: 'fluent = answered smoothly, shaky = stumbled, unknown = could not answer.' },
      note: str('The answer and feedback, up to 20000 characters. Markdown is fine.'),
      company: str('Optional company id or name. When that company has its own version of the answer, the attempt counts for that version; otherwise for the shared answer.'),
    }, ['question']),
    async run(service, args) {
      const { item, all } = await findItem(service, args.question);
      const company = args.company === undefined ? null : findCompany(args.company, all);
      const row = company ? companyRow(company.id, item.id, all) : undefined;
      if (company && !row) throw new PracticeError(`${displayCode(item)} 不在 ${company.name} 的清单里。`, 404);
      const id = crypto.randomUUID();
      await service.practice({ itemId: item.id, variantId: row?.variant_id ?? null, revision: item.revision, id, rating: args.rating ?? null, note: args.note ?? '', day: studyDay(service.clock()) });
      return { recorded: true, attempt_id: id, question: displayCode(item), ...(company ? { company: company.name, answer: row?.variant_id ? 'company' : 'shared' } : {}) };
    },
  },
  {
    name: 'practice_add_question', title: '添加题目', annotations: write,
    description: 'Add a question to a category. Deep-dive questions use a code whose second letter is the category letter, e.g. SA01 under A.',
    inputSchema: schema({
      group_id: str('Category id from practice_overview.'), prompt: str('The question.'), outline: str('Key points of a good answer.'),
      script: str('A full model answer.'), code: str('Own code, unique in the set, e.g. A12.'), question_type: str('Short type label.'),
      reference_url: str('An http(s) link.'),
    }, ['group_id', 'prompt']),
    async run(service, args) {
      return service.saveItem({ groupId: args.group_id, prompt: args.prompt, outline: args.outline ?? '', script: args.script ?? '',
        code: args.code ?? '', question_type: args.question_type ?? '', reference_url: args.reference_url ?? '' });
    },
  },
  {
    name: 'practice_update_question', title: '修改题目', annotations: { ...write, idempotentHint: true },
    description: 'Edit a question. Fields left out stay as they are. Can also move it to another category (also in another set), star it, archive or restore it, or change its position (0 = first). Each content change is kept in the site\'s content history.',
    inputSchema: schema({
      question: str('Question id, own code or Q-number.'), prompt: str('New question text.'), outline: str('New key points.'),
      script: str('New model answer.'), code: str('New own code.'), question_type: str('New type label.'), reference_url: str('New http(s) link.'),
      group_id: str('Move to this category, in any set. Practice history, stars and the Q-number move with it; the own code must be free in the target set.'), starred: { type: 'boolean' }, archived: { type: 'boolean', description: 'true archives (hides), false restores. Nothing is ever deleted.' },
      position: { type: 'integer', minimum: 0, description: 'Sort position inside the category.' },
    }, ['question']),
    async run(service, args) {
      const { item } = await findItem(service, args.question);
      const pick = (key: 'prompt' | 'outline' | 'script' | 'code' | 'question_type' | 'reference_url') => typeof args[key] === 'string' ? args[key] : item[key];
      const flag = (key: 'starred' | 'archived') => typeof args[key] === 'boolean' ? args[key] : !!item[key];
      await service.saveItem({ id: item.id, groupId: typeof args.group_id === 'string' ? args.group_id : item.group_id, revision: item.revision,
        starred: flag('starred'), archived: flag('archived'), sortOrder: typeof args.position === 'number' ? args.position : undefined,
        prompt: pick('prompt'), outline: pick('outline'), script: pick('script'), code: pick('code'), question_type: pick('question_type'), reference_url: pick('reference_url') });
      return { updated: true, id: item.id };
    },
  },
  {
    name: 'practice_add_group', title: '添加分类', annotations: write,
    description: 'Add a category (group) to a set.',
    inputSchema: schema({ set_id: str('Set id from practice_overview.'), name: str('Category name.') }, ['set_id', 'name']),
    async run(service, args) { return service.saveGroup({ setId: args.set_id, name: args.name }); },
  },
  {
    name: 'practice_add_plan', title: '添加复习计划', annotations: write,
    description: 'Schedule a review plan for a day: whole categories and/or a list of question codes (one per line).',
    inputSchema: schema({
      day: str('YYYY-MM-DD.'), title: str('Short title.'), group_ids: { type: 'array', items: { type: 'string' }, description: 'Category ids.' },
      codes: str('Question codes, one per line.'),
    }, ['day', 'title']),
    async run(service, args) {
      return service.savePlan({ mode: 'create', id: crypto.randomUUID(), day: args.day, title: args.title, groupIds: args.group_ids ?? [], source: args.codes ?? '' });
    },
  },
  {
    name: 'practice_add_interview', title: '添加面试', annotations: write,
    description: 'Add an upcoming interview to a company\'s schedule so it shows with a countdown in today\'s plan. A new company name creates the company; codes join that company\'s practice list.',
    inputSchema: schema({ company: str('Company name.'), day: str('YYYY-MM-DD.'), stage: str('e.g. 一次面接.'), note: str('Notes, up to 2000 characters.'), codes: str('Questions to prepare, one code per line; the site shows how many are not passed yet.') }, ['company', 'day']),
    async run(service, args) {
      return service.saveInterview({ mode: 'create', id: crypto.randomUUID(), company: args.company, day: args.day, stage: args.stage ?? '', note: args.note ?? '', source: args.codes ?? '' });
    },
  },
  {
    name: 'practice_companies', title: '企业清单', annotations: read,
    description: 'Companies with their practice lists. Each row uses the company\'s own version of the answer (answer="company", its own outline, script and progress) or the shared answer (answer="shared"). own = a question only this company asks; hidden = the question or its category is archived but stays on the list.',
    inputSchema: schema({ company: str('Optional company id or name: only that company, with full rows.'), include_archived: { type: 'boolean' } }),
    async run(service, args) {
      const all = await bank(service);
      const chosen = args.company === undefined ? all.companies.filter(entry => args.include_archived === true || !entry.archived) : [findCompany(args.company, all)];
      return { companies: chosen.map(company => {
        const rows = all.companyItems.filter(row => row.company_id === company.id);
        return { id: company.id, name: company.name, note: clip(company.note, 300), archived: !!company.archived, passed: rows.filter(row => fluentProgress(row).score >= 100).length, total: rows.length,
          interviews: all.interviews.filter(entry => entry.company_id === company.id && !entry.archived).map(entry => ({ id: entry.id, stage: entry.stage, day: entry.day })),
          questions: rows.map(row => ({ id: row.id, code: displayCode(row), number: questionCode(row), prompt: clip(row.prompt, 120), answer: row.variant_id ? 'company' : 'shared',
            own: !!row.own, hidden: !!row.hidden, rating: row.current_rating, progress: `${fluentProgress(row).score}/100`, has_outline: !!row.outline.trim() })) };
      }) };
    },
  },
  {
    name: 'practice_save_company', title: '新建或修改企业', annotations: write,
    description: 'Create a company (name must be new) or rename it / change its note when company_id is given.',
    inputSchema: schema({ company_id: str('Existing company id; leave out to create.'), name: str('Company name.'), note: str('Notes, up to 2000 characters.') }, ['name']),
    async run(service, args) {
      return args.company_id === undefined
        ? service.companies.saveCompany({ mode: 'create', id: crypto.randomUUID(), name: args.name, note: args.note ?? '' })
        : service.companies.saveCompany({ mode: 'update', id: args.company_id, name: args.name, note: args.note });
    },
  },
  {
    name: 'practice_company_add_questions', title: '加题到企业清单', annotations: write,
    description: 'Add questions to a company list. Questions from the company bank (企业专用题库) start with an empty company version of the answer; others use the shared answer.',
    inputSchema: schema({ company: str('Company id or name.'), questions: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 200, description: 'Question ids, own codes or Q-numbers.' } }, ['company', 'questions']),
    async run(service, args) {
      const all = await bank(service), company = findCompany(args.company, all);
      const ids: string[] = [];
      for (const ref of Array.isArray(args.questions) ? args.questions : []) ids.push((await findItem(service, ref, all)).item.id);
      return service.companies.saveCompanyItems({ mode: 'add', companyId: company.id, itemIds: ids });
    },
  },
  {
    name: 'practice_company_answer', title: '修改本公司版回答', annotations: write,
    description: 'For a question on a company list: mode "company" switches it to the company\'s own version and saves outline/script when given (fields left out stay); mode "shared" switches back to the shared answer (the company version and its history are kept and come back when switched again). Never invent personal experiences.',
    inputSchema: schema({ company: str('Company id or name.'), question: str('Question id, own code or Q-number.'), mode: { type: 'string', enum: ['company', 'shared'] },
      outline: str('Company version outline (key points).'), script: str('Company version model answer.') }, ['company', 'question', 'mode']),
    async run(service, args) {
      const all = await bank(service), company = findCompany(args.company, all), { item } = await findItem(service, args.question, all);
      if (!companyRow(company.id, item.id, all)) throw new PracticeError(`${displayCode(item)} 不在 ${company.name} 的清单里。`, 404);
      if (args.mode === 'shared') { await service.companies.saveVariant({ mode: 'shared', companyId: company.id, itemId: item.id }); return { company: company.name, answer: 'shared' }; }
      await service.companies.saveVariant({ mode: 'open', companyId: company.id, itemId: item.id });
      if (args.outline !== undefined || args.script !== undefined) {
        const row = companyRow(company.id, item.id, await bank(service))!;
        await service.companies.saveVariant({ mode: 'save', variantId: row.variant_id, revision: row.variant_revision, outline: args.outline, script: args.script });
      }
      return { company: company.name, answer: 'company' };
    },
  },
  {
    name: 'practice_bulk_update', title: '批量加星或存档', annotations: { ...write, idempotentHint: true },
    description: 'Star/unstar or archive/restore several questions at once. All or nothing: if any question changed meanwhile, none are changed.',
    inputSchema: schema({
      questions: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 1000, description: 'Question ids, own codes or Q-numbers.' },
      starred: { type: 'boolean' }, archived: { type: 'boolean', description: 'true archives, false restores.' },
    }, ['questions']),
    async run(service, args) {
      const refs = Array.isArray(args.questions) ? args.questions : [];
      const all = await bank(service), found = await Promise.all(refs.map(ref => findItem(service, ref, all)));
      await service.bulk({ items: found.map(({ item }) => ({ id: item.id, revision: item.revision })), starred: args.starred, archived: args.archived });
      return { updated: found.map(({ item }) => displayCode(item)) };
    },
  },
  {
    name: 'practice_find_codes', title: '按编号找题', annotations: read,
    description: 'Resolve a pasted list of question codes (one per line, bullets and trailing text allowed) to questions, in the given order. Use it to run a custom practice round.',
    inputSchema: schema({ codes: str('Codes, one per line.') }, ['codes']),
    async run(service, args) {
      const all = await bank(service), source = String(args.codes ?? '');
      // Only visible questions count; codes that point at archived ones are reported separately.
      const { matched, unmatched } = parseCodeList(source, all.items.filter(item => !hidden(item, all)));
      const archived = parseCodeList(unmatched.join('\n'), all.items.filter(item => hidden(item, all)));
      return { questions: matched.map(item => summary(item, all)), archived: archived.matched.map(item => summary(item, all)), unmatched: archived.unmatched };
    },
  },
  {
    name: 'practice_save_set', title: '新建或重命名题库', annotations: write,
    description: 'Create a new practice set (question bank), or rename one when set_id is given.',
    inputSchema: schema({ set_id: str('Existing set id to rename. Leave out to create.'), name: str('Set name.') }, ['name']),
    async run(service, args) { return service.saveSet({ id: args.set_id, name: args.name }); },
  },
  {
    name: 'practice_update_group', title: '修改分类', annotations: { ...write, idempotentHint: true },
    description: 'Rename a category, archive or restore it, or change its position in the set (0 = first).',
    inputSchema: schema({
      group_id: str('Category id.'), name: str('New name.'), archived: { type: 'boolean', description: 'true archives, false restores.' },
      position: { type: 'integer', minimum: 0 },
    }, ['group_id']),
    async run(service, args) {
      const all = await bank(service), group = all.groups.find(entry => entry.id === args.group_id);
      if (!group) throw new PracticeError('找不到分类。', 404);
      return service.saveGroup({ id: group.id, name: typeof args.name === 'string' ? args.name : group.name,
        archived: typeof args.archived === 'boolean' ? args.archived : !!group.archived, sortOrder: typeof args.position === 'number' ? args.position : undefined });
    },
  },
  {
    name: 'practice_import', title: '批量导入题目', annotations: write,
    description: `Import or update many questions in one set from text. preview defaults to true: first preview, show the user, then call with preview=false. Exception: AI-generated additions in the dedicated drill category may proceed immediately after an error-free preview with updated=0; report afterwards. Editing or archiving existing questions still requires confirmation. Existing questions are matched by ID:/CODE: and only updated, never removed. Format (the instructions shown to users, in Chinese):\n${importInstructions}`,
    inputSchema: schema({ set_id: str('Target set id.'), text: str('Text in the Weave import format.'), preview: { type: 'boolean' } }, ['set_id', 'text']),
    async run(service, args) {
      if (typeof args.text !== 'string' || !args.text.trim() || args.text.length > 1_000_000) throw new PracticeError('导入文本为空或过长。');
      const result = await service.importContent(String(args.set_id ?? ''), args.text, args.preview !== false);
      return { ...result, changes: result.changes.slice(0, 100), changes_total: result.changes.length };
    },
  },
  {
    name: 'practice_import_history', title: '导入记录', annotations: read,
    description: 'List past imports, or with import_id show what that import added and changed (before/after).',
    inputSchema: schema({ import_id: str('An import id from the list.') }),
    async run(service, args) {
      return typeof args.import_id === 'string' ? { changes: await service.importChanges(args.import_id) } : { imports: await service.imports() };
    },
  },
  {
    name: 'practice_save_template', title: '保存练习模板', annotations: write,
    description: 'Custom-practice templates are saved code lists. Create one (name + codes), or with template_id rename it or archive/restore it. A template\'s codes cannot be edited; create a new one instead.',
    inputSchema: schema({
      template_id: str('Existing template id.'), name: str('Template name.'), codes: str('Question codes, one per line (create only).'),
      archived: { type: 'boolean', description: 'true archives, false restores.' },
    }),
    async run(service, args) {
      if (typeof args.template_id !== 'string') return service.saveTemplate({ mode: 'create', id: crypto.randomUUID(), name: args.name, source: args.codes });
      if (typeof args.name === 'string') await service.saveTemplate({ mode: 'rename', id: args.template_id, name: args.name });
      if (typeof args.archived === 'boolean') await service.saveTemplate({ mode: args.archived ? 'archive' : 'restore', id: args.template_id });
      return { id: args.template_id };
    },
  },
  {
    name: 'practice_update_plan', title: '修改复习计划', annotations: { ...write, idempotentHint: true },
    description: 'Change a review plan: title, day, categories or codes; mark it done or not done; archive or restore it. Fields left out stay as they are.',
    inputSchema: schema({
      plan_id: str('Plan id.'), title: str('New title.'), day: str('New day, YYYY-MM-DD.'),
      group_ids: { type: 'array', items: { type: 'string' } }, codes: str('Question codes, one per line.'),
      done: { type: 'boolean' }, archived: { type: 'boolean', description: 'true archives, false restores.' },
    }, ['plan_id']),
    async run(service, args) {
      const id = String(args.plan_id ?? '');
      const plan = await service.db.prepare('SELECT * FROM practice_plans WHERE id=?').bind(id).first<PracticePlan>();
      if (!plan) throw new PracticeError('找不到计划。', 404);
      if (['title', 'day', 'group_ids', 'codes'].some(key => args[key] !== undefined)) {
        await service.savePlan({ mode: 'update', id, title: args.title ?? plan.title, day: args.day ?? plan.day,
          groupIds: args.group_ids ?? planGroupIds(plan), source: args.codes ?? plan.source });
      }
      if (typeof args.done === 'boolean') await service.savePlan({ mode: args.done ? 'done' : 'undone', id });
      if (typeof args.archived === 'boolean') await service.savePlan({ mode: args.archived ? 'archive' : 'restore', id });
      return { id };
    },
  },
  {
    name: 'practice_update_interview', title: '修改面试', annotations: { ...write, idempotentHint: true },
    description: 'Change an interview\'s company, stage, day or note, or archive/restore it. Fields left out stay as they are.',
    inputSchema: schema({
      interview_id: str('Interview id.'), company: str('Company.'), stage: str('Stage.'), day: str('YYYY-MM-DD.'), note: str('Notes.'), codes: str('Questions to prepare, one code per line.'),
      archived: { type: 'boolean', description: 'true archives, false restores.' },
    }, ['interview_id']),
    async run(service, args) {
      const id = String(args.interview_id ?? '');
      const entry = (await service.dashboard()).interviews.find((value: PracticeInterview) => value.id === id);
      if (!entry) throw new PracticeError('找不到面试。', 404);
      if (['company', 'stage', 'day', 'note', 'codes'].some(key => args[key] !== undefined)) {
        await service.saveInterview({ mode: 'update', id, company: args.company ?? entry.company, stage: args.stage ?? entry.stage,
          day: args.day ?? entry.day, note: args.note ?? entry.note, source: args.codes ?? entry.source });
      }
      if (typeof args.archived === 'boolean') await service.saveInterview({ mode: args.archived ? 'archive' : 'restore', id });
      return { id };
    },
  },
  {
    name: 'practice_update_attempt', title: '修改练习记录', annotations: { ...write, idempotentHint: true },
    description: 'Change a past practice attempt\'s rating or note, or hide/unhide it (hidden attempts stop counting but are kept). Attempt ids come from practice_get_question.',
    inputSchema: schema({
      question: str('Question id, own code or Q-number.'), attempt_id: str('Attempt id.'),
      rating: { type: ['string', 'null'], enum: ['fluent', 'shaky', 'unknown', null] }, note: str('New note.'),
      hidden: { type: 'boolean', description: 'true hides the attempt, false shows it again.' },
    }, ['question', 'attempt_id']),
    async run(service, args) {
      const { item } = await findItem(service, args.question);
      await service.changeAttempt({ itemId: item.id, attemptId: args.attempt_id, revision: item.revision, rating: args.rating, note: args.note,
        deleted: typeof args.hidden === 'boolean' ? Number(args.hidden) : undefined });
      return { updated: true };
    },
  },
  {
    name: 'practice_set_goal', title: '设置每日目标', annotations: { ...write, idempotentHint: true },
    description: 'Set the daily goal: how many questions to practise per day (1–500).',
    inputSchema: schema({ goal: { type: 'integer', minimum: 1, maximum: 500 } }, ['goal']),
    async run(service, args) { await service.saveGoal({ goal: args.goal }); return { goal: args.goal }; },
  },
  {
    name: 'practice_export', title: '导出题库', annotations: read,
    description: 'Export sets as Markdown with every question, model answer and attempt (archived included). Can be long; prefer practice_list_questions for browsing.',
    inputSchema: schema({ set_ids: { type: 'array', items: { type: 'string' }, description: 'Leave out for all sets.' } }),
    async run(service, args) {
      return { markdown: exportMarkdown(await service.exportSnapshot(Array.isArray(args.set_ids) && args.set_ids.length ? args.set_ids as string[] : undefined)) };
    },
  },
];
