import { COMPANY_SET_NAME, OWN_GROUP_SUFFIX, identifier, MAX_SCRIPT, normalized, PracticeError, resolveCodeList, revision, scoredFluentCount, text, type Attempt, type CompanyItem, type PracticeCompany } from './domain.ts';
import type { PracticeDatabase, Statement } from './service.ts';

type Input = Record<string, unknown>;
const conflict = () => new PracticeError('数据已在其他设备更新，请刷新后重试。', 409);
const companyKey = (name: string) => normalized(name).toLocaleLowerCase();
/** The company's own category in the company bank. */
export const ownGroupName = (company: string) => `${company}${OWN_GROUP_SUFFIX}`;

/** Progress columns for one answer: the shared answer when `variant` is NULL, otherwise that variant. */
function progressColumns(variant: string) {
  const same = `a.item_id=i.id AND a.variant_id IS ${variant} AND a.deleted=0`;
  const count = (rating: string) => `(SELECT COUNT(*) FROM practice_attempts a WHERE ${same} AND a.rating='${rating}') ${rating}_count`;
  return `(SELECT COUNT(*) FROM practice_attempts a WHERE ${same} AND a.study_day=?) today_count,
    (SELECT a.id FROM practice_attempts a WHERE ${same} AND a.study_day=? ORDER BY a.sequence DESC LIMIT 1) latest_id,
    (SELECT a.rating FROM practice_attempts a WHERE ${same} AND a.study_day=? ORDER BY a.sequence DESC LIMIT 1) latest_rating,
    (SELECT a.rating FROM practice_attempts a WHERE ${same} AND a.rating IS NOT NULL ORDER BY a.sequence DESC LIMIT 1) current_rating,
    (SELECT a.created_at FROM practice_attempts a WHERE ${same} AND a.rating IS NOT NULL ORDER BY a.sequence DESC LIMIT 1) last_rated_at,
    (SELECT COUNT(*) FROM practice_attempts a WHERE ${same}) total_count,
    ${count('fluent')},${count('shaky')},${count('unknown')}`;
}

/** Companies, their practice lists and per-company answers (variants). */
export class CompanyPractice {
  db: PracticeDatabase;
  clock: () => Date;
  constructor(db: PracticeDatabase, clock: () => Date) { this.db = db; this.clock = clock; }
  private sql(query: string, ...values: unknown[]) { return this.db.prepare(query).bind(...values); }

  /** The bank for company questions: the saved one, else the set named 企业专用题库, else a new one. */
  async companySet(create = true) {
    const saved = await this.sql(`SELECT s.id FROM practice_settings p JOIN practice_sets s ON s.id=p.value WHERE p.key='company_set_id'`).first<{ id: string }>();
    if (saved) return saved.id;
    let id = (await this.sql('SELECT id FROM practice_sets WHERE name=? ORDER BY created_at,id LIMIT 1', COMPANY_SET_NAME).first<{ id: string }>())?.id;
    if (!id && !create) return '';
    if (!id) {
      id = crypto.randomUUID();
      await this.sql('INSERT INTO practice_sets (id,name,created_at) VALUES (?,?,?)', id, COMPANY_SET_NAME, this.clock().toISOString()).run();
    }
    await this.sql("INSERT INTO practice_settings (key,value) VALUES ('company_set_id',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", id).run();
    return id;
  }

  async companies() {
    return (await this.sql(`SELECT c.*,(SELECT g.id FROM practice_groups g WHERE g.company_id=c.id ORDER BY g.archived,g.sort_order LIMIT 1) group_id
      FROM practice_companies c ORDER BY c.archived,c.created_at,c.id`).all<PracticeCompany>()).results;
  }

  /** Every active row of every active company list, with the progress of the answer the row uses. */
  async rows(day: string): Promise<CompanyItem[]> {
    const rows = (await this.sql(`SELECT ci.company_id,ci.sort_order list_order,v.id variant_id,v.revision variant_revision,
      i.id,i.group_id,i.prompt,COALESCE(v.outline,i.outline) outline,COALESCE(v.script,i.script) script,i.outline shared_outline,i.script shared_script,i.starred,i.archived,
      i.question_type,i.code,i.reference_url,i.sort_order,i.revision,n.number question_number,g.name group_name,
      (i.archived OR g.archived) hidden,(g.company_id IS ci.company_id) own,${progressColumns('v.id')}
      FROM practice_company_items ci JOIN practice_companies c ON c.id=ci.company_id
      JOIN practice_items i ON i.id=ci.item_id JOIN practice_groups g ON g.id=i.group_id
      JOIN practice_question_numbers n ON n.item_id=i.id
      LEFT JOIN practice_variants v ON v.company_id=ci.company_id AND v.item_id=ci.item_id AND v.archived=0
      WHERE ci.archived=0 AND c.archived=0 ORDER BY ci.company_id,ci.sort_order,n.number`, day, day, day).all<Omit<CompanyItem, 'scored_count'>>()).results;
    const fluent = (await this.sql(`SELECT DISTINCT a.sequence,a.item_id,a.variant_id,a.rating,a.created_at,a.deleted FROM practice_attempts a
      JOIN practice_company_items ci ON ci.item_id=a.item_id AND ci.archived=0 WHERE a.deleted=0 AND a.rating='fluent' ORDER BY a.sequence`)
      .all<Pick<Attempt, 'item_id' | 'variant_id' | 'rating' | 'created_at' | 'deleted'>>()).results;
    const byAnswer = Map.groupBy(fluent, attempt => `${attempt.item_id}|${attempt.variant_id ?? ''}`);
    return rows.map(row => ({ ...row, scored_count: scoredFluentCount(byAnswer.get(`${row.id}|${row.variant_id ?? ''}`) ?? []) }));
  }

  private async company(id: string) {
    const company = await this.sql('SELECT * FROM practice_companies WHERE id=?', id).first<PracticeCompany>();
    if (!company) throw new PracticeError('找不到企业。', 404);
    return company;
  }

  /** Finds a company by name (ignoring case and spacing) or creates it; the caller's id makes a retried create safe. */
  async ensureCompany(name: string, id: string = crypto.randomUUID(), note = '') {
    const key = companyKey(name), now = this.clock().toISOString();
    await this.sql('INSERT INTO practice_companies (id,name,name_key,note,created_at,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING', id, name, key, note, now, now).run();
    const saved = await this.sql('SELECT * FROM practice_companies WHERE name_key=?', key).first<PracticeCompany>();
    if (!saved) throw conflict();
    return saved;
  }

  async saveCompany(input: Input) {
    const now = this.clock().toISOString();
    if (input.mode === 'create') {
      const id = identifier(input.id), name = text(input.name, 100), note = text(input.note ?? '', 2000, false);
      const existing = await this.sql('SELECT id FROM practice_companies WHERE name_key=? AND id<>?', companyKey(name), id).first();
      if (existing) throw new PracticeError('已有同名企业（包含已归档企业）。');
      return { id: (await this.ensureCompany(name, id, note)).id };
    }
    const id = identifier(input.id), current = await this.company(id);
    if (input.mode === 'update') {
      const name = text(input.name, 100), note = input.note === undefined ? current.note : text(input.note, 2000, false);
      if (await this.sql('SELECT id FROM practice_companies WHERE name_key=? AND id<>?', companyKey(name), id).first()) throw new PracticeError('已有同名企业（包含已归档企业）。');
      await this.sql('UPDATE practice_companies SET name=?,name_key=?,note=?,updated_at=? WHERE id=?', name, companyKey(name), note, now, id).run();
      return { id };
    }
    if (input.mode !== 'archive' && input.mode !== 'restore') throw new PracticeError('未知操作。');
    await this.sql('UPDATE practice_companies SET archived=?,updated_at=? WHERE id=?', input.mode === 'archive' ? 1 : 0, now, id).run();
    return { id };
  }

  /** The company's own category in the company bank, created on first use. */
  async ownGroup(companyId: string) {
    const company = await this.company(companyId);
    const existing = await this.sql('SELECT id,archived FROM practice_groups WHERE company_id=? ORDER BY archived,sort_order LIMIT 1', companyId).first<{ id: string; archived: number }>();
    if (existing) {
      if (existing.archived) throw new PracticeError('这家企业的专属大类已归档，请先恢复。');
      return existing.id;
    }
    const setId = await this.companySet(), name = ownGroupName(company.name), key = normalized(name);
    const clash = await this.sql('SELECT id,company_id FROM practice_groups WHERE set_id=? AND name_key=?', setId, key).first<{ id: string; company_id: string | null }>();
    if (clash) {
      if (clash.company_id && clash.company_id !== companyId) throw new PracticeError('已有同名分类（包含已归档分类）。');
      await this.sql('UPDATE practice_groups SET company_id=? WHERE id=? AND company_id IS NULL', companyId, clash.id).run();
      return clash.id;
    }
    const id = crypto.randomUUID();
    await this.sql('INSERT INTO practice_groups (id,set_id,name,name_key,sort_order,company_id) SELECT ?,?,?,?,COALESCE(MAX(sort_order),-1)+1,? FROM practice_groups WHERE set_id=?',
      id, setId, name, key, companyId, setId).run();
    return id;
  }

  /** Adds questions to a company list. Questions from the company bank get a variant (their answer differs per company),
   *  unless they are the company's own questions or `variants` is false; questions from other banks use the shared answer. */
  async addItems(companyId: string, itemIds: string[], variants = true) {
    await this.company(companyId);
    const setId = await this.companySet(), now = this.clock().toISOString(), ids = JSON.stringify(itemIds);
    const found = (await this.sql(`SELECT i.id,g.set_id,g.company_id FROM practice_items i JOIN practice_groups g ON g.id=i.group_id
      WHERE i.id IN (SELECT value FROM json_each(?))`, ids).all<{ id: string; set_id: string; company_id: string | null }>()).results;
    if (found.length !== new Set(itemIds).size) throw new PracticeError('找不到题目。', 404);
    const statements: Statement[] = [
      this.sql(`INSERT INTO practice_company_items (company_id,item_id,sort_order,created_at)
        SELECT ?,j.value,(SELECT COALESCE(MAX(sort_order),-1) FROM practice_company_items WHERE company_id=?)+1+j.key,? FROM json_each(?) j WHERE true
        ON CONFLICT(company_id,item_id) DO UPDATE SET archived=0`, companyId, companyId, now, ids),
    ];
    if (variants) {
      for (const row of found.filter(row => row.set_id === setId && row.company_id !== companyId)) statements.push(this.variantStatement(companyId, row.id, now));
    }
    await this.db.batch(statements);
    return { companyId, added: itemIds.length };
  }

  private variantStatement(companyId: string, itemId: string, now: string) {
    return this.sql(`INSERT INTO practice_variants (id,company_id,item_id,created_at,updated_at) VALUES (?,?,?,?,?)
      ON CONFLICT(company_id,item_id) DO UPDATE SET archived=0,updated_at=excluded.updated_at WHERE practice_variants.archived=1`,
      crypto.randomUUID(), companyId, itemId, now, now);
  }

  async saveCompanyItems(input: Input) {
    const companyId = identifier(input.companyId);
    const raw = Array.isArray(input.itemIds) ? input.itemIds : [];
    if (!raw.length || raw.length > 500) throw new PracticeError('请选择题目。');
    const itemIds = [...new Set(raw.map(identifier))];
    if (input.mode === 'add') return this.addItems(companyId, itemIds);
    if (input.mode === 'remove') {
      await this.sql('UPDATE practice_company_items SET archived=1 WHERE company_id=? AND item_id IN (SELECT value FROM json_each(?))', companyId, JSON.stringify(itemIds)).run();
      return { companyId };
    }
    if (input.mode === 'order') {
      await this.sql('UPDATE practice_company_items SET sort_order=(SELECT j.key FROM json_each(?) j WHERE j.value=item_id) WHERE company_id=? AND item_id IN (SELECT value FROM json_each(?))',
        JSON.stringify(itemIds), companyId, JSON.stringify(itemIds)).run();
      return { companyId };
    }
    throw new PracticeError('未知操作。');
  }

  /** open: the company answers this question its own way (a variant, empty at first); shared: back to the shared
   *  answer (the variant is archived with its history); save: edit the variant's outline or script. */
  async saveVariant(input: Input) {
    const now = this.clock().toISOString();
    if (input.mode === 'open' || input.mode === 'shared') {
      const companyId = identifier(input.companyId), itemId = identifier(input.itemId);
      if (!await this.sql('SELECT 1 FROM practice_company_items WHERE company_id=? AND item_id=? AND archived=0', companyId, itemId).first()) throw new PracticeError('这道题不在企业清单里。', 404);
      if (input.mode === 'open') await this.variantStatement(companyId, itemId, now).run();
      else await this.sql('UPDATE practice_variants SET archived=1,updated_at=? WHERE company_id=? AND item_id=?', now, companyId, itemId).run();
      return { companyId };
    }
    if (input.mode !== 'save') throw new PracticeError('未知操作。');
    const id = identifier(input.variantId), current = await this.variant(id);
    const outline = input.outline === undefined ? current.outline : text(input.outline, 200_000, false);
    const script = input.script === undefined ? current.script : text(input.script, MAX_SCRIPT, false);
    const result = await this.sql('UPDATE practice_variants SET outline=?,script=?,revision=revision+1,updated_at=? WHERE id=? AND revision=? AND archived=0',
      outline, script, now, id, revision(input.revision)).run();
    if (!result.meta.changes) throw conflict();
    return { id };
  }

  async variant(id: string) {
    const variant = await this.sql('SELECT * FROM practice_variants WHERE id=?', id).first<{ id: string; company_id: string; item_id: string; outline: string; script: string; revision: number; archived: number }>();
    if (!variant) throw new PracticeError('找不到本公司版。', 404);
    return variant;
  }

  /** Whether a practice record may use this question and answer. A variant must be active and belong to the question;
   *  an archived question (or one in an archived category) may still be practised from a company list that holds it. */
  async checkPractice(itemId: string, variantId: string | null, hidden: boolean) {
    if (variantId) {
      const variant = await this.variant(variantId);
      if (variant.item_id !== itemId) throw conflict();
      if (variant.archived) throw new PracticeError('本公司版已改回通用回答，请刷新。', 409);
    }
    if (hidden && !await this.sql(`SELECT 1 FROM practice_company_items ci JOIN practice_companies c ON c.id=ci.company_id
      WHERE ci.item_id=? AND ci.archived=0 AND c.archived=0`, itemId).first()) throw new PracticeError('请先恢复已归档题目或分类。');
  }

  /** Turns a saved template into a company list, then archives the template. Codes resolve to hidden questions too
   *  (they are reported, never unarchived); lines that name no question are returned as `missing`. Rows use the
   *  shared answer, so the practice already done on them keeps counting. */
  async convertTemplate(input: Input) {
    const templateId = identifier(input.templateId), name = text(input.name, 100);
    const template = await this.sql('SELECT * FROM practice_templates WHERE id=?', templateId).first<{ id: string; source: string; archived: number }>();
    if (!template) throw new PracticeError('找不到模板。', 404);
    const refs = (await this.sql(`SELECT i.id,i.code,n.number question_number,(i.archived OR g.archived) hidden,g.name group_name FROM practice_items i
      JOIN practice_groups g ON g.id=i.group_id JOIN practice_question_numbers n ON n.item_id=i.id`).all<{ id: string; code: string; question_number: number; hidden: number; group_name: string }>()).results
      .map(row => ({ ...row, hidden: !!row.hidden }));
    const { matched, missing } = resolveCodeList(template.source, refs);
    const company = await this.ensureCompany(name, identifier(input.companyId ?? crypto.randomUUID()));
    if (matched.length) await this.addItems(company.id, matched.map(row => row.id), false);
    await this.sql('UPDATE practice_templates SET archived=1,updated_at=? WHERE id=?', this.clock().toISOString(), templateId).run();
    return { companyId: company.id, added: matched.length, missing,
      hidden: matched.filter(row => row.hidden).map(row => ({ code: row.code || `Q${String(row.question_number).padStart(4, '0')}`, group: row.group_name })) };
  }

  /** One-time: every interview gets a company (found or created by name) and its saved codes join that company's list. */
  async convertInterviews() {
    if (await this.sql("SELECT 1 FROM practice_settings WHERE key='interview_companies'").first()) return;
    const interviews = (await this.sql('SELECT id,company,source FROM practice_interviews WHERE company_id IS NULL ORDER BY day,created_at,id').all<{ id: string; company: string; source: string }>()).results;
    if (interviews.length) {
      const refs = (await this.sql(`SELECT i.id,i.code,n.number question_number,(i.archived OR g.archived) hidden FROM practice_items i
        JOIN practice_groups g ON g.id=i.group_id JOIN practice_question_numbers n ON n.item_id=i.id`).all<{ id: string; code: string; question_number: number; hidden: number }>()).results
        .map(row => ({ ...row, hidden: !!row.hidden }));
      for (const interview of interviews) {
        const company = await this.ensureCompany(normalized(interview.company));
        const ids = resolveCodeList(interview.source, refs).matched.map(row => row.id);
        if (ids.length) await this.addItems(company.id, ids, false);
        await this.sql('UPDATE practice_interviews SET company_id=? WHERE id=? AND company_id IS NULL', company.id, interview.id).run();
      }
    }
    await this.sql("INSERT OR IGNORE INTO practice_settings (key,value) VALUES ('interview_companies','1')").run();
  }
}
