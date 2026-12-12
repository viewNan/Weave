import { addDays, planDay, resolveCodeList, scoredFluentCount, storedCodeList, type PracticeInterview, type PracticePlan, DEFAULT_DAILY_GOAL, identifier, MAX_SCRIPT, normalized, PracticeError, rating, referenceUrl, revision, studyDay, text, type Attempt, type Dashboard, type ImportChange, type ImportRecord, type PracticeGroup, type PracticeItem, type PracticeSet, type PracticeTemplate, type Undo } from './domain.ts';
import { parseImport } from './import-format.ts';
import { CompanyPractice } from './companies.ts';
import { planImport } from './import-plan.ts';
import type { PracticeExportSnapshot } from './export.ts';

export type Statement = {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
};
export type PracticeDatabase = { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<{ meta: { changes: number } }[]> };
type Input = Record<string, unknown>;
const conflict = () => new PracticeError('数据已在其他设备更新，请刷新后重试。', 409);
function chunks(rows: unknown[], limit = 400_000) {
  const result: string[] = [];
  let current: string[] = [], size = 0;
  for (const row of rows) {
    const encoded = JSON.stringify(row), length = new TextEncoder().encode(encoded).length;
    if (current.length && size + length > limit) { result.push(`[${current.join(',')}]`); current = []; size = 0; }
    current.push(encoded); size += length;
  }
  if (current.length) result.push(`[${current.join(',')}]`);
  return result;
}

export class PracticeService {
  db: PracticeDatabase;
  clock: () => Date;
  companies: CompanyPractice;
  constructor(db: PracticeDatabase, clock = () => new Date()) { this.db = db; this.clock = clock; this.companies = new CompanyPractice(db, clock); }
  private sql(query: string, ...values: unknown[]) { return this.db.prepare(query).bind(...values); }
  /** Every question's own code and Q-number, for turning saved code lists into Q-numbers. */
  private async codeRefs() {
    return (await this.sql(`SELECT i.code,n.number question_number,(i.archived OR g.archived) hidden FROM practice_items i
      JOIN practice_groups g ON g.id=i.group_id JOIN practice_question_numbers n ON n.item_id=i.id`).all<{ code: string; question_number: number; hidden: number }>()).results
      .map(row => ({ ...row, hidden: !!row.hidden }));
  }
  private async codeRefsWithIds() {
    return (await this.sql(`SELECT i.id,i.code,n.number question_number,(i.archived OR g.archived) hidden FROM practice_items i
      JOIN practice_groups g ON g.id=i.group_id JOIN practice_question_numbers n ON n.item_id=i.id`).all<{ id: string; code: string; question_number: number; hidden: number }>()).results
      .map(row => ({ ...row, hidden: !!row.hidden }));
  }
  private async companyById(id: string) {
    const company = await this.sql('SELECT * FROM practice_companies WHERE id=?', id).first<{ id: string; name: string }>();
    if (!company) throw new PracticeError('找不到企业。', 404);
    return company;
  }
  private async storedList(source: string) { return source.trim() ? storedCodeList(source, await this.codeRefs()) : source; }
  /** One-time conversion of lists saved before Q-numbers were stored; the setting marks it done. */
  private async convertSavedLists() {
    if (await this.sql("SELECT 1 FROM practice_settings WHERE key='code_lists_q_numbers'").first()) return;
    const refs = await this.codeRefs(), statements: Statement[] = [];
    for (const table of ['practice_templates', 'practice_plans', 'practice_interviews']) {
      for (const row of (await this.sql(`SELECT id,source FROM ${table} WHERE source<>''`).all<{ id: string; source: string }>()).results) {
        const next = storedCodeList(row.source, refs);
        if (next !== row.source) statements.push(this.sql(`UPDATE ${table} SET source=? WHERE id=? AND source=?`, next, row.id, row.source));
      }
    }
    statements.push(this.sql("INSERT OR IGNORE INTO practice_settings (key,value) VALUES ('code_lists_q_numbers','1')"));
    await this.db.batch(statements);
  }
  async dashboard(requested?: string | string[]): Promise<Dashboard> {
    await this.convertSavedLists();
    await this.companies.convertInterviews();
    const companySetId = await this.companies.companySet(false);
    const sets = (await this.sql('SELECT * FROM practice_sets ORDER BY created_at,id').all<PracticeSet>()).results;
    const wanted = [...new Set((Array.isArray(requested) ? requested : [requested]).filter((id): id is string => !!id))];
    if (wanted.some(id => !sets.some(set => set.id === id))) throw new PracticeError('找不到练习集。', 404);
    // Selected sets keep the bank's own set order, whatever order they were requested in.
    const setIds = wanted.length ? sets.filter(set => wanted.includes(set.id)).map(set => set.id) : sets.slice(0, 1).map(set => set.id);
    const setId = setIds[0] ?? '', day = studyDay(this.clock()), selection = JSON.stringify(setIds);
    const setRank = new Map(setIds.map((id, index) => [id, index]));
    const groups = (await this.sql('SELECT * FROM practice_groups WHERE set_id IN (SELECT value FROM json_each(?)) ORDER BY sort_order,id', selection).all<PracticeGroup>()).results
      .sort((a, b) => (setRank.get(a.set_id) ?? 0) - (setRank.get(b.set_id) ?? 0));
    const items = (await this.sql(`SELECT i.*,n.number question_number,
      COALESCE(c.total_count,0) total_count,COALESCE(c.fluent_count,0) fluent_count,
      COALESCE(c.shaky_count,0) shaky_count,COALESCE(c.unknown_count,0) unknown_count,
      (SELECT COUNT(*) FROM practice_attempts a WHERE a.item_id=i.id AND a.variant_id IS NULL AND a.study_day=? AND a.deleted=0) today_count,
      (SELECT a.id FROM practice_attempts a WHERE a.item_id=i.id AND a.variant_id IS NULL AND a.study_day=? AND a.deleted=0 ORDER BY a.sequence DESC LIMIT 1) latest_id,
      (SELECT a.rating FROM practice_attempts a WHERE a.item_id=i.id AND a.variant_id IS NULL AND a.study_day=? AND a.deleted=0 ORDER BY a.sequence DESC LIMIT 1) latest_rating,
      (SELECT a.rating FROM practice_attempts a WHERE a.item_id=i.id AND a.variant_id IS NULL AND a.deleted=0 AND a.rating IS NOT NULL ORDER BY a.sequence DESC LIMIT 1) current_rating,
      (SELECT a.created_at FROM practice_attempts a WHERE a.item_id=i.id AND a.variant_id IS NULL AND a.deleted=0 AND a.rating IS NOT NULL ORDER BY a.sequence DESC LIMIT 1) last_rated_at
      FROM practice_items i JOIN practice_groups g ON g.id=i.group_id
      JOIN practice_question_numbers n ON n.item_id=i.id
      LEFT JOIN (SELECT item_id,COUNT(*) total_count,
        SUM(CASE WHEN rating='fluent' THEN 1 ELSE 0 END) fluent_count,
        SUM(CASE WHEN rating='shaky' THEN 1 ELSE 0 END) shaky_count,
        SUM(CASE WHEN rating='unknown' THEN 1 ELSE 0 END) unknown_count
        FROM practice_attempts WHERE deleted=0 AND variant_id IS NULL GROUP BY item_id) c ON c.item_id=i.id
      WHERE g.set_id IN (SELECT value FROM json_each(?)) ORDER BY i.sort_order,i.id`, day, day, day, selection).all<Omit<PracticeItem, 'scored_count'>>()).results
      .map(item => ({ ...item, scored_count: 0 }));
    // Scoring depends on the gap since the last scoring answer, so it is counted here rather than in SQL.
    const fluent = (await this.sql(`SELECT a.item_id,a.rating,a.created_at,a.deleted FROM practice_attempts a JOIN practice_items i ON i.id=a.item_id
      JOIN practice_groups g ON g.id=i.group_id WHERE a.deleted=0 AND a.variant_id IS NULL AND a.rating='fluent' AND g.set_id IN (SELECT value FROM json_each(?)) ORDER BY a.item_id,a.sequence`, selection)
      .all<Pick<Attempt, 'item_id' | 'rating' | 'created_at' | 'deleted'>>()).results;
    const byItem = Map.groupBy(fluent, attempt => attempt.item_id);
    for (const item of items) item.scored_count = scoredFluentCount(byItem.get(item.id) ?? []);
    const goal = await this.sql("SELECT value FROM practice_settings WHERE key='daily_goal'").first<{ value: string }>();
    const templates = (await this.sql('SELECT * FROM practice_templates ORDER BY created_at,id').all<PracticeTemplate>()).results;
    const interviews = (await this.sql('SELECT * FROM practice_interviews ORDER BY day,created_at,id').all<PracticeInterview>()).results;
    // Finished plans stay visible for a month; open ones stay until done or archived.
    const plans = (await this.sql('SELECT * FROM practice_plans WHERE archived=0 AND (done=0 OR day>=?) ORDER BY day,created_at,id', addDays(day, -30)).all<PracticePlan>()).results;
    const companies = await this.companies.companies(), companyItems = await this.companies.rows(day);
    return { companies, companyItems, companySetId, interviews, plans, templates, sets, setId, setIds, groups, items, day, dailyGoal: Number(goal?.value) || DEFAULT_DAILY_GOAL };
  }
  /** Attempts of one answer: the shared answer, or a company's variant when `variantId` is given. */
  async history(itemId: string, variantId: string | null = null) {
    await this.item(itemId);
    return (await this.sql('SELECT * FROM practice_attempts WHERE item_id=? AND variant_id IS ? ORDER BY sequence DESC', itemId, variantId).all<Attempt>()).results;
  }
  async exportSnapshot(setIds?: string | string[]): Promise<PracticeExportSnapshot> {
    const selected = setIds === undefined ? null : Array.isArray(setIds) ? setIds : [setIds];
    const scope = selected ? JSON.stringify(selected) : null;
    // One read statement gives content and attempts from the same database snapshot.
    const row = await this.sql(`SELECT
      (SELECT json_group_array(json_object('id',id,'name',name,'created_at',created_at))
        FROM (SELECT * FROM practice_sets WHERE (? IS NULL OR id IN (SELECT value FROM json_each(?))) ORDER BY created_at,id)) sets_json,
      (SELECT json_group_array(json_object('id',id,'set_id',set_id,'name',name,'name_key',name_key,'sort_order',sort_order,'archived',archived))
        FROM (SELECT * FROM practice_groups WHERE (? IS NULL OR set_id IN (SELECT value FROM json_each(?))) ORDER BY set_id,sort_order,id)) groups_json,
      (SELECT json_group_array(json_object('id',id,'question_number',question_number,'group_id',group_id,'prompt',prompt,'prompt_key',prompt_key,'outline',outline,'question_type',question_type,'code',code,'script',script,'reference_url',reference_url,'sort_order',sort_order,'starred',starred,'archived',archived,'revision',revision))
        FROM (SELECT i.*,n.number question_number FROM practice_items i JOIN practice_question_numbers n ON n.item_id=i.id
          JOIN practice_groups g ON g.id=i.group_id WHERE (? IS NULL OR g.set_id IN (SELECT value FROM json_each(?))) ORDER BY n.number)) items_json,
      (SELECT json_group_array(json_object('id',id,'sequence',sequence,'item_id',item_id,'variant_id',variant_id,'rating',rating,'note',note,'study_day',study_day,'created_at',created_at,'deleted',deleted))
        FROM (SELECT a.* FROM practice_attempts a JOIN practice_items i ON i.id=a.item_id
          JOIN practice_groups g ON g.id=i.group_id WHERE (? IS NULL OR g.set_id IN (SELECT value FROM json_each(?))) ORDER BY a.sequence)) attempts_json,
      (SELECT json_group_array(json_object('id',id,'name',name,'note',note,'archived',archived,'created_at',created_at)) FROM (SELECT * FROM practice_companies ORDER BY created_at,id)) companies_json,
      (SELECT json_group_array(json_object('company_id',company_id,'item_id',item_id,'sort_order',sort_order,'archived',archived)) FROM (SELECT * FROM practice_company_items ORDER BY company_id,sort_order)) company_items_json,
      (SELECT json_group_array(json_object('id',id,'company_id',company_id,'item_id',item_id,'outline',outline,'script',script,'archived',archived,'revision',revision)) FROM (SELECT * FROM practice_variants ORDER BY created_at,id)) variants_json,
      COALESCE((SELECT seq FROM sqlite_sequence WHERE name='practice_question_numbers'),0) numbering_last_allocated`,
      scope, scope, scope, scope, scope, scope, scope, scope).first<{ sets_json: string; groups_json: string; items_json: string; attempts_json: string; companies_json: string; company_items_json: string; variants_json: string; numbering_last_allocated: number }>();
    if (!row) throw new PracticeError('数据服务暂不可用，请稍后重试。', 503);
    const sets = JSON.parse(row.sets_json);
    if (selected && sets.length !== new Set(selected).size) throw new PracticeError('找不到练习集。', 404);
    return { schema_version: 1, exported_at: this.clock().toISOString(), scope: selected ? 'current' : 'all', timezone: 'Asia/Tokyo', study_day_boundary: '04:00',
      numbering_last_allocated: row.numbering_last_allocated, sets, groups: JSON.parse(row.groups_json), items: JSON.parse(row.items_json), attempts: JSON.parse(row.attempts_json),
      companies: JSON.parse(row.companies_json), company_items: JSON.parse(row.company_items_json), variants: JSON.parse(row.variants_json) };
  }
  /** The question as AI feedback should judge it: with a company's own outline and script when `variantId` is given. */
  async evaluationItem(id: string, variantId: string | null = null) {
    const item = await this.sql('SELECT * FROM practice_items WHERE id=?', id).first<PracticeItem>();
    if (!item) throw new PracticeError('找不到该题目。', 404);
    if (!variantId) return item;
    const variant = await this.companies.variant(variantId);
    if (variant.item_id !== id) throw new PracticeError('找不到本公司版。', 404);
    return { ...item, outline: variant.outline, script: variant.script };
  }
  private async item(id: string) {
    const item = await this.sql('SELECT * FROM practice_items WHERE id=?', id).first<PracticeItem>();
    if (!item) throw new PracticeError('找不到题目。', 404);
    return item;
  }
  private async group(id: string) {
    const group = await this.sql('SELECT * FROM practice_groups WHERE id=?', id).first<PracticeGroup>();
    if (!group) throw new PracticeError('找不到分类。', 404);
    return group;
  }
  async saveTemplate(input: Input) {
    const id = identifier(input.id), now = this.clock().toISOString();
    if (input.mode === 'create') {
      const name = text(input.name, 100);
      text(input.source, 10000);
      // Lines naming one question are stored as its Q-number; the client's creation ID makes retries safe.
      const source = await this.storedList(input.source as string);
      await this.sql('INSERT INTO practice_templates (id,name,source,created_at,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING', id, name, source, now, now).run();
      const saved = await this.sql('SELECT * FROM practice_templates WHERE id=?', id).first<PracticeTemplate>();
      if (saved?.name !== name || saved.source !== source) throw conflict();
      return { id };
    }
    let result;
    if (input.mode === 'rename') {
      result = await this.sql('UPDATE practice_templates SET name=?,updated_at=? WHERE id=?', text(input.name, 100), now, id).run();
    } else if (input.mode === 'archive' || input.mode === 'restore') {
      result = await this.sql('UPDATE practice_templates SET archived=?,updated_at=? WHERE id=?', input.mode === 'archive' ? 1 : 0, now, id).run();
    } else throw new PracticeError('未知操作。');
    if (!result.meta.changes) throw new PracticeError('找不到模板。', 404);
    return { id };
  }
  /** An interview is a date on a company's schedule. A company name that is new creates the company; codes given with
   *  the interview (older clients and the MCP tools) are kept and also join that company's list. */
  async saveInterview(input: Input) {
    const id = identifier(input.id), now = this.clock().toISOString();
    if (input.mode === 'create' || input.mode === 'update') {
      const company = input.companyId ? await this.companyById(identifier(input.companyId)) : await this.companies.ensureCompany(normalized(text(input.company, 100)));
      // The form no longer edits codes, so an update without them keeps the saved ones.
      const kept = input.source === undefined && input.mode === 'update' ? (await this.sql('SELECT source FROM practice_interviews WHERE id=?', id).first<{ source: string }>())?.source ?? '' : null;
      const source = kept ?? await this.storedList(text(input.source ?? '', 10000, false));
      const fields = [company.name, company.id, text(input.stage ?? '', 100, false), planDay(input.day), source, text(input.note ?? '', 2000, false)];
      if (input.mode === 'create') {
        // The client's creation ID makes a retried create safe.
        await this.sql('INSERT INTO practice_interviews (id,company,company_id,stage,day,source,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING', id, ...fields, now, now).run();
        const saved = await this.sql('SELECT company,company_id,stage,day,source,note FROM practice_interviews WHERE id=?', id).first<Record<string, string>>();
        if (!saved || Object.values(saved).join('\0') !== fields.join('\0')) throw conflict();
      } else {
        const result = await this.sql('UPDATE practice_interviews SET company=?,company_id=?,stage=?,day=?,source=?,note=?,updated_at=? WHERE id=?', ...fields, now, id).run();
        if (!result.meta.changes) throw new PracticeError('找不到面试。', 404);
      }
      const listed = source.trim() ? resolveCodeList(source, await this.codeRefsWithIds()).matched.map(row => row.id) : [];
      if (listed.length) await this.companies.addItems(company.id, listed, false);
      return { id, companyId: company.id };
    }
    if (input.mode !== 'archive' && input.mode !== 'restore') throw new PracticeError('未知操作。');
    const result = await this.sql('UPDATE practice_interviews SET archived=?,updated_at=? WHERE id=?', input.mode === 'archive' ? 1 : 0, now, id).run();
    if (!result.meta.changes) throw new PracticeError('找不到面试。', 404);
    return { id };
  }
  async savePlan(input: Input) {
    const id = identifier(input.id), now = this.clock().toISOString();
    if (input.mode === 'create' || input.mode === 'update') {
      const raw = Array.isArray(input.groupIds) ? input.groupIds : [];
      if (raw.length > 200) throw new PracticeError('模块过多。');
      const groups = JSON.stringify([...new Set(raw.map(identifier))]), source = await this.storedList(text(input.source ?? '', 10000, false));
      if (groups === '[]' && !source) throw new PracticeError('请选择模块或粘贴题号。');
      const fields = [planDay(input.day), text(input.title, 100), groups, source];
      if (input.mode === 'create') {
        await this.sql('INSERT INTO practice_plans (id,day,title,group_ids,source,created_at,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING', id, ...fields, now, now).run();
        const saved = await this.sql('SELECT day,title,group_ids,source FROM practice_plans WHERE id=?', id).first<Record<string, string>>();
        if (!saved || Object.values(saved).join('\0') !== fields.join('\0')) throw conflict();
        return { id };
      }
      const result = await this.sql('UPDATE practice_plans SET day=?,title=?,group_ids=?,source=?,updated_at=? WHERE id=?', ...fields, now, id).run();
      if (!result.meta.changes) throw new PracticeError('找不到计划。', 404);
      return { id };
    }
    let result;
    if (input.mode === 'move') result = await this.sql('UPDATE practice_plans SET day=?,updated_at=? WHERE id=?', planDay(input.day), now, id).run();
    else if (input.mode === 'done' || input.mode === 'undone') result = await this.sql('UPDATE practice_plans SET done=?,updated_at=? WHERE id=?', input.mode === 'done' ? 1 : 0, now, id).run();
    else if (input.mode === 'archive' || input.mode === 'restore') result = await this.sql('UPDATE practice_plans SET archived=?,updated_at=? WHERE id=?', input.mode === 'archive' ? 1 : 0, now, id).run();
    else throw new PracticeError('未知操作。');
    if (!result.meta.changes) throw new PracticeError('找不到计划。', 404);
    return { id };
  }
  async saveSet(input: Input) {
    const name = text(input.name, 100);
    if (input.id) {
      const result = await this.sql('UPDATE practice_sets SET name=? WHERE id=?', name, identifier(input.id)).run();
      if (!result.meta.changes) throw new PracticeError('找不到练习集。', 404);
      return { id: input.id };
    }
    const id = crypto.randomUUID();
    await this.sql('INSERT INTO practice_sets (id,name,created_at) VALUES (?,?,?)', id, name, this.clock().toISOString()).run();
    return { id };
  }
  async saveGroup(input: Input) {
    const name = text(input.name, 100), key = normalized(name);
    if (input.id) {
      const id = identifier(input.id), current = await this.group(id);
      const duplicate = await this.sql('SELECT id FROM practice_groups WHERE set_id=? AND name_key=? AND id<>?', current.set_id, key, id).first();
      if (duplicate) throw new PracticeError('已有同名分类（包含已归档分类）。');
      await this.sql('UPDATE practice_groups SET name=?,name_key=?,archived=?,sort_order=? WHERE id=?', name, key, input.archived === true ? 1 : 0,
        input.sortOrder === undefined ? current.sort_order : revision(input.sortOrder), id).run();
      return { id };
    }
    const setId = identifier(input.setId), id = crypto.randomUUID();
    if (await this.sql('SELECT id FROM practice_groups WHERE set_id=? AND name_key=?', setId, key).first()) throw new PracticeError('已有同名分类（包含已归档分类）。');
    await this.sql('INSERT INTO practice_groups (id,set_id,name,name_key,sort_order) SELECT ?,?,?,?,COALESCE(MAX(sort_order),-1)+1 FROM practice_groups WHERE set_id=?', id, setId, name, key, setId).run();
    return { id };
  }
  async saveItem(input: Input) {
    const groupId = identifier(input.groupId), group = await this.group(groupId);
    if (group.archived) throw new PracticeError('请先恢复已归档分类。');
    const prompt = text(input.prompt, 4000), outline = text(input.outline ?? '', 200_000, false), key = normalized(prompt);
    if (await this.sql('SELECT id FROM practice_items WHERE group_id=? AND prompt_key=? AND id<>?', groupId, key, input.id ? identifier(input.id) : '').first()) throw new PracticeError('分类中已有相同题目（包含已归档题目）。');
    const current = input.id ? await this.item(identifier(input.id)) : null;
    const questionType = input.question_type === undefined ? current?.question_type ?? '' : text(input.question_type, 40, false);
    const code = input.code === undefined ? current?.code ?? '' : text(input.code, 40, false);
    const script = input.script === undefined ? current?.script ?? '' : text(input.script, MAX_SCRIPT, false);
    const link = input.reference_url === undefined ? current?.reference_url ?? '' : referenceUrl(input.reference_url);
    // Own codes are unique per set, so a move to another set checks the code there too.
    // The id and the Q-number are global, so attempts, stars and history move with the question.
    const movedSet = current ? (await this.group(current.group_id)).set_id !== group.set_id : false;
    if (code && (code !== current?.code || movedSet) && await this.sql(`SELECT i.id FROM practice_items i JOIN practice_groups g ON g.id=i.group_id
      WHERE g.set_id=? AND i.code=? AND i.id<>?`, group.set_id, code, current?.id ?? '').first()) throw new PracticeError('练习集中已有相同编号 code。');
    if (current) {
      const id = current.id;
      const result = await this.sql('UPDATE practice_items SET group_id=?,prompt=?,prompt_key=?,outline=?,question_type=?,code=?,script=?,reference_url=?,starred=?,archived=?,sort_order=?,revision=revision+1 WHERE id=? AND revision=?',
        groupId, prompt, key, outline, questionType, code, script, link, input.starred === true ? 1 : 0, input.archived === true ? 1 : 0,
        input.sortOrder === undefined ? current.sort_order : revision(input.sortOrder), id, revision(input.revision)).run();
      if (!result.meta.changes) throw conflict();
      return { id };
    }
    const id = crypto.randomUUID();
    await this.sql('INSERT INTO practice_items (id,group_id,prompt,prompt_key,outline,question_type,code,script,reference_url,sort_order) SELECT ?,?,?,?,?,?,?,?,?,COALESCE(MAX(sort_order),-1)+1 FROM practice_items WHERE group_id=?', id, groupId, prompt, key, outline, questionType, code, script, link, groupId).run();
    return { id };
  }
  async importContent(setId: string, source: string, preview: boolean) {
    const parsed = parseImport(source);
    if (parsed.errors.length) return { errors: parsed.errors, count: parsed.count, added: 0, updated: 0, unchanged: 0, changes: [] as ImportChange[], imported: false };
    const plan = planImport(parsed, await this.dashboard(setId));
    const { added, updated, unchanged, changes, errors } = plan;
    const summary = { errors, count: parsed.count, added, updated, unchanged, changes };
    if (preview || errors.length || !changes.length) return { ...summary, imported: !preview && !errors.length };
    const importId = crypto.randomUUID();
    const updates = plan.writes.filter(write => write.revision !== null), inserts = plan.writes.filter(write => write.revision === null);
    const expected = JSON.stringify(updates.map(write => ({ id: write.id, revision: write.revision })));
    const statements = [
      // A NULL count breaks the NOT NULL constraint, so a question changed since it was read rolls the whole import back.
      this.sql(`INSERT INTO practice_imports (id,set_id,created_at,added,updated,unchanged)
        SELECT ?,?,?,?,CASE WHEN (SELECT COUNT(*) FROM json_each(?) j JOIN practice_items i
          ON i.id=json_extract(j.value,'$.id') AND i.revision=json_extract(j.value,'$.revision'))=? THEN ? ELSE NULL END,?`,
        importId, setId, this.clock().toISOString(), added, expected, updates.length, updated, unchanged),
      this.sql(`INSERT INTO practice_groups (id,set_id,name,name_key,sort_order)
        SELECT json_extract(value,'$.id'),?,json_extract(value,'$.name'),json_extract(value,'$.key'),json_extract(value,'$.sort') FROM json_each(?)`,
        setId, JSON.stringify(plan.newGroups)),
    ];
    // Chunks keep every bound value well inside the D1 per-value size limit.
    for (const chunk of chunks(updates)) statements.push(this.sql(`UPDATE practice_items SET
        group_id=json_extract(j.value,'$.group_id'),prompt=json_extract(j.value,'$.prompt'),prompt_key=json_extract(j.value,'$.prompt_key'),
        outline=json_extract(j.value,'$.outline'),question_type=json_extract(j.value,'$.question_type'),code=json_extract(j.value,'$.code'),script=json_extract(j.value,'$.script'),
        reference_url=json_extract(j.value,'$.reference_url'),sort_order=json_extract(j.value,'$.sort'),revision=practice_items.revision+1
      FROM json_each(?) j WHERE practice_items.id=json_extract(j.value,'$.id')`, chunk));
    for (const chunk of chunks(inserts)) statements.push(this.sql(`INSERT INTO practice_items (id,group_id,prompt,prompt_key,outline,question_type,code,script,reference_url,sort_order)
      SELECT json_extract(value,'$.id'),json_extract(value,'$.group_id'),json_extract(value,'$.prompt'),json_extract(value,'$.prompt_key'),
        json_extract(value,'$.outline'),json_extract(value,'$.question_type'),json_extract(value,'$.code'),json_extract(value,'$.script'),json_extract(value,'$.reference_url'),json_extract(value,'$.sort')
      FROM json_each(?) ORDER BY key`, chunk));
    for (const chunk of chunks(plan.archive)) statements.push(this.sql(`INSERT INTO practice_import_changes (import_id,position,item_id,kind,before_json,after_json)
      SELECT ?,json_extract(value,'$.position'),json_extract(value,'$.item_id'),json_extract(value,'$.kind'),json_extract(value,'$.before'),json_extract(value,'$.after')
      FROM json_each(?)`, importId, chunk));
    try { await this.db.batch(statements); }
    catch (error) {
      if (error instanceof Error && /constraint/i.test(error.message)) throw conflict();
      throw error;
    }
    return { ...summary, imported: true };
  }
  async imports() {
    return (await this.sql(`SELECT p.*,s.name set_name FROM practice_imports p JOIN practice_sets s ON s.id=p.set_id
      ORDER BY p.created_at DESC,p.rowid DESC LIMIT 100`).all<ImportRecord>()).results;
  }
  async importChanges(importId: string): Promise<ImportChange[]> {
    const rows = (await this.sql(`SELECT c.kind,c.item_id,c.before_json,c.after_json,n.number question_number FROM practice_import_changes c
      LEFT JOIN practice_question_numbers n ON n.item_id=c.item_id WHERE c.import_id=? ORDER BY c.position`, importId)
      .all<{ kind: ImportChange['kind']; item_id: string; before_json: string | null; after_json: string; question_number: number | null }>()).results;
    if (!rows.length) throw new PracticeError('找不到导入记录。', 404);
    return rows.map(row => ({ kind: row.kind, item_id: row.item_id, question_number: row.question_number,
      before: row.before_json ? JSON.parse(row.before_json) : null, after: JSON.parse(row.after_json) }));
  }
  async saveGoal(input: Input) {
    const goal = revision(input.goal);
    if (goal < 1 || goal > 500) throw new PracticeError('每日目标需为 1–500 题。');
    await this.sql("INSERT INTO practice_settings (key,value) VALUES ('daily_goal',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", String(goal)).run();
    return {};
  }
  /** Batch management: star or archive several questions at once; any stale revision cancels all of them. */
  async bulk(input: Input) {
    const entries = Array.isArray(input.items) ? input.items as Input[] : [];
    if (!entries.length || entries.length > 1000) throw new PracticeError('请选择题目。');
    const starred = typeof input.starred === 'boolean' ? Number(input.starred) : null;
    const archived = typeof input.archived === 'boolean' ? Number(input.archived) : null;
    if (starred === null && archived === null) throw new PracticeError('未知操作。');
    const targets = JSON.stringify(entries.map(entry => ({ id: identifier(entry.id), revision: revision(entry.revision) })));
    const result = await this.sql(`UPDATE practice_items SET starred=COALESCE(?,starred),archived=COALESCE(?,archived),revision=revision+1
      WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each(?))
        AND (SELECT COUNT(*) FROM json_each(?) j JOIN practice_items i
          ON i.id=json_extract(j.value,'$.id') AND i.revision=json_extract(j.value,'$.revision'))=?`,
      starred, archived, targets, targets, entries.length).run();
    if (!result.meta.changes) throw conflict();
    return {};
  }
  private async commit(itemId: string, expected: number, statements: Statement[]) {
    const result = await this.db.batch([...statements,
      this.sql('UPDATE practice_items SET revision=revision+1 WHERE id=? AND revision=?', itemId, expected)]);
    if (!result.at(-1)?.meta.changes) throw conflict();
  }
  async record(input: Input): Promise<{ undo?: Undo }> {
    const itemId = identifier(input.itemId), expected = revision(input.revision), id = identifier(input.id), now = this.clock(), day = studyDay(now);
    if (input.day !== day) throw new PracticeError('已过凌晨 4 点，请刷新后重新操作。', 409);
    if (!['check', 'rate', 'again'].includes(String(input.mode))) throw new PracticeError('未知操作。');
    const targetRating = input.mode === 'rate' ? rating(input.rating) : null;
    // Retrying a creation always refers to the original row, even after later attempts.
    const variantId = input.variantId ? identifier(input.variantId) : null;
    const retried = await this.sql('SELECT item_id,variant_id FROM practice_attempts WHERE id=?', id).first<{ item_id: string; variant_id: string | null }>();
    if (retried) { if (retried.item_id !== itemId || retried.variant_id !== variantId) throw conflict(); return {}; }
    const item = await this.item(itemId);
    await this.companies.checkPractice(itemId, variantId, !!item.archived || !!(await this.group(item.group_id)).archived);
    const latest = await this.sql('SELECT * FROM practice_attempts WHERE item_id=? AND variant_id IS ? AND study_day=? AND deleted=0 ORDER BY sequence DESC LIMIT 1', itemId, variantId, day).first<Attempt>();
    if (input.mode === 'check' && latest) return {};
    if (item.revision !== expected) throw conflict();
    if (input.mode === 'rate' && latest) {
      if (latest.rating === targetRating) return {};
      await this.commit(itemId, expected, [this.sql('UPDATE practice_attempts SET rating=? WHERE id=? AND (SELECT revision FROM practice_items WHERE id=?)=?', targetRating, latest.id, itemId, expected)]);
      return { undo: { itemId, attemptId: latest.id, rating: latest.rating, revision: expected + 1 } };
    }
    await this.commit(itemId, expected, [this.sql(`INSERT INTO practice_attempts (id,item_id,variant_id,rating,study_day,created_at)
      SELECT ?,?,?,?,?,? WHERE (SELECT revision FROM practice_items WHERE id=?)=?`, id, itemId, variantId, targetRating, day, now.toISOString(), itemId, expected)]);
    return { undo: { itemId, attemptId: id, deleted: 1, revision: expected + 1 } };
  }
  async practice(input: Input) {
    const itemId = identifier(input.itemId), expected = revision(input.revision), id = identifier(input.id), now = this.clock(), day = studyDay(now);
    const value = rating(input.rating), note = text(input.note ?? '', 20_000, false);
    if (input.day !== day) throw new PracticeError('已过凌晨 4 点，请刷新后重新操作。', 409);
    const variantId = input.variantId ? identifier(input.variantId) : null;
    const current = await this.sql('SELECT * FROM practice_attempts WHERE id=?', id).first<Attempt>();
    if (current && (current.item_id !== itemId || (current.variant_id ?? null) !== variantId)) throw conflict();
    if (current && current.rating === value && current.note === note && !current.deleted) return {};
    const item = await this.item(itemId);
    await this.companies.checkPractice(itemId, variantId, !!item.archived || !!(await this.group(item.group_id)).archived);
    if (item.revision !== expected) throw conflict();
    await this.commit(itemId, expected, [current
      ? this.sql('UPDATE practice_attempts SET rating=?,note=?,deleted=0 WHERE id=? AND (SELECT revision FROM practice_items WHERE id=?)=?', value, note, id, itemId, expected)
      : this.sql(`INSERT INTO practice_attempts (id,item_id,variant_id,rating,note,study_day,created_at)
          SELECT ?,?,?,?,?,?,? WHERE (SELECT revision FROM practice_items WHERE id=?)=?`, id, itemId, variantId, value, note, day, now.toISOString(), itemId, expected)]);
    return {};
  }
  async changeAttempt(input: Input): Promise<{ undo: Undo }> {
    const id = identifier(input.attemptId), itemId = identifier(input.itemId), expected = revision(input.revision);
    const current = await this.sql('SELECT * FROM practice_attempts WHERE id=? AND item_id=?', id, itemId).first<Attempt>();
    if (!current) throw new PracticeError('找不到练习记录。', 404);
    const nextRating = input.rating === undefined ? current.rating : rating(input.rating);
    const note = input.note === undefined ? current.note : text(input.note, 20_000, false);
    if (input.deleted !== undefined && input.deleted !== 0 && input.deleted !== 1) throw new PracticeError('删除状态无效。');
    const deleted = input.deleted === undefined ? current.deleted : input.deleted;
    await this.commit(itemId, expected, [this.sql('UPDATE practice_attempts SET rating=?,note=?,deleted=? WHERE id=? AND item_id=? AND (SELECT revision FROM practice_items WHERE id=?)=?', nextRating, note, deleted, id, itemId, itemId, expected)]);
    return { undo: { itemId, attemptId: id, rating: current.rating, note: current.note, deleted: current.deleted, revision: expected + 1 } };
  }
  /** A question only this company asks: it goes into the company's own category and onto its list. */
  async companyQuestion(input: Input) {
    const companyId = identifier(input.companyId), groupId = await this.companies.ownGroup(companyId);
    const { id } = await this.saveItem({ ...input, id: undefined, groupId });
    await this.companies.addItems(companyId, [id]);
    return { id, companyId };
  }
  async execute(input: Input) {
    switch (input.action) {
      case 'template': return this.saveTemplate(input);
      case 'interview': return this.saveInterview(input);
      case 'plan': return this.savePlan(input);
      case 'set': return this.saveSet(input);
      case 'group': return this.saveGroup(input);
      case 'item': return this.saveItem(input);
      case 'import': return this.importContent(identifier(input.setId), text(input.source, 1_000_000), input.preview === true);
      case 'record': return this.record(input);
      case 'attempt': return this.changeAttempt(input);
      case 'practice': return this.practice(input);
      case 'bulk': return this.bulk(input);
      case 'goal': return this.saveGoal(input);
      case 'company': return this.companies.saveCompany(input);
      case 'company_items': return this.companies.saveCompanyItems(input);
      case 'variant': return this.companies.saveVariant(input);
      case 'convert_template': return this.companies.convertTemplate(input);
      case 'company_question': return this.companyQuestion(input);
      default: throw new PracticeError('未知操作。');
    }
  }
}
