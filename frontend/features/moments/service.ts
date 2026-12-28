import { identifier, PracticeError, revision } from '../practice/domain.ts';
import type { PracticeDatabase } from '../practice/service.ts';
import { answerText, followUps, japanToday, kind, lookBack, momentText, monthAnswers, newestFirst, pastDay, pastMonth, type Moment, type MonthRecord } from './domain.ts';

type Input = Record<string, unknown>;
type Row = Omit<Moment, 'look_back_past'> & { look_back_past: string };
const fromRow = (row: Row): Moment => ({ ...row, look_back_past: JSON.parse(row.look_back_past) });
const conflict = () => new PracticeError('这里刚在别处改过，已经换成最新的。你写的还在。', 409);

export class MomentService {
  db: PracticeDatabase;
  clock: () => Date;
  constructor(db: PracticeDatabase, clock = () => new Date()) { this.db = db; this.clock = clock; }
  private sql(query: string, ...values: unknown[]) { return this.db.prepare(query).bind(...values); }
  private today() { return japanToday(this.clock()); }

  async list(): Promise<{ today: string; moments: Moment[]; months: MonthRecord[] }> {
    const moments = (await this.sql('SELECT * FROM moments').all<Row>()).results.map(fromRow).sort(newestFirst);
    const months = (await this.sql('SELECT month,answers,revision FROM moment_months ORDER BY month').all<{ month: string; answers: string; revision: number }>()).results;
    return { today: this.today(), moments, months: months.map(row => ({ ...row, answers: JSON.parse(row.answers) })) };
  }
  private async find(id: string) {
    const row = await this.sql('SELECT * FROM moments WHERE id=?', id).first<Row>();
    if (!row) throw new PracticeError('这一条已经不在了。', 404);
    return fromRow(row);
  }

  /** The page picks the id, so sending the same note again after a lost connection updates it instead of adding a copy. */
  async add(input: Input, source: Moment['source'] = 'me'): Promise<Moment> {
    const id = identifier(input.id), now = this.clock().toISOString(), today = this.today();
    const values = [momentText(input.text), kind(input.kind ?? 'other'), input.happened_on === undefined ? today : pastDay(input.happened_on, today),
      ...followUps.map(key => answerText(input[key] ?? ''))];
    const saved = await this.sql(`INSERT INTO moments (id,text,kind,happened_on,${followUps.join(',')},source,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET text=excluded.text,kind=excluded.kind,happened_on=excluded.happened_on,updated_at=excluded.updated_at
      WHERE moments.revision=0`, id, ...values, source, now, now).run();
    if (!saved.meta.changes) throw conflict();
    return this.find(id);
  }

  /** Changes only the fields that are sent, and only when the page had the latest version. */
  async update(input: Input): Promise<Moment> {
    const id = identifier(input.id), expected = revision(input.revision), changes: Record<string, string> = {};
    if (input.text !== undefined) changes.text = momentText(input.text);
    if (input.kind !== undefined) changes.kind = kind(input.kind);
    if (input.happened_on !== undefined) changes.happened_on = pastDay(input.happened_on, this.today());
    if (input.look_back !== undefined) { changes.look_back = lookBack(input.look_back); changes.look_back_on = changes.look_back && this.today(); }
    if (input.look_back_note !== undefined) changes.look_back_note = answerText(input.look_back_note);
    // Looking again keeps the look-back so far. It is read here, and the revision check below refuses the write if it changed since.
    if (input.look_again === true && changes.look_back) {
      const { look_back: answer, look_back_note: note, look_back_on: on, look_back_past: past } = await this.find(id);
      if (answer) { changes.look_back_past = JSON.stringify([...past, { answer, note, on }]); changes.look_back_note ??= ''; }
    }
    for (const key of followUps) if (input[key] !== undefined) changes[key] = answerText(input[key]);
    const keys = Object.keys(changes);
    if (!keys.length) throw new PracticeError('请求格式无效。');
    const saved = await this.sql(`UPDATE moments SET ${keys.map(key => `${key}=?`).join(',')},revision=revision+1,updated_at=? WHERE id=? AND revision=?`,
      ...Object.values(changes), this.clock().toISOString(), id, expected).run();
    const current = await this.find(id);
    if (!saved.meta.changes) throw conflict();
    return current;
  }

  async remove(input: Input) {
    const id = identifier(input.id);
    const removed = await this.sql('DELETE FROM moments WHERE id=? AND revision=?', id, revision(input.revision)).run();
    if (!removed.meta.changes) { await this.find(id); throw conflict(); }
    return { id };
  }

  /** revision is null for a month that has not been filled in yet. */
  async saveMonth(input: Input): Promise<MonthRecord> {
    const month = pastMonth(input.month, this.today()), answers = monthAnswers(input.answers), now = this.clock().toISOString();
    const saved = input.revision === null
      ? await this.sql('INSERT OR IGNORE INTO moment_months (month,answers,updated_at) VALUES (?,?,?)', month, JSON.stringify(answers), now).run()
      : await this.sql('UPDATE moment_months SET answers=?,revision=revision+1,updated_at=? WHERE month=? AND revision=?', JSON.stringify(answers), now, month, revision(input.revision)).run();
    if (!saved.meta.changes) throw conflict();
    return { month, answers, revision: input.revision === null ? 0 : Number(input.revision) + 1 };
  }

  async execute(input: Input) {
    switch (input.action) {
      case 'add': return { moment: await this.add(input) };
      case 'update': return { moment: await this.update(input) };
      case 'remove': return { removed: await this.remove(input) };
      case 'month': return { month: await this.saveMonth(input) };
      default: throw new PracticeError('请求格式无效。');
    }
  }
}
