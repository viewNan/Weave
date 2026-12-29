// Tools for the owner's private notes (/console/moments). They read and add: nothing here changes or deletes a note.
import { followUps, kinds, type Moment } from '../moments/domain.ts';
import { MomentService } from '../moments/service.ts';
import { PracticeError } from '../practice/domain.ts';
import { read, schema, str, write, type Tool } from './tools.ts';

const day = { pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const kindHelp = 'rough = did not go smoothly, decision = made a decision, surprise = did not expect it, told = someone said something, curious = a question or idea that just popped up, no answer needed, other = everyday jottings and passing thoughts, or anything that fits none of these';
/** Drops empty answers, so an unanswered question is not mistaken for an answer. */
const shown = ({ created_at: _created, updated_at: _updated, revision: _revision, source, ...note }: Moment) =>
  ({ ...Object.fromEntries(Object.entries(note).filter(([, value]) => value.length)), written_by: source === 'ai' ? 'ai' : 'owner' });
const limit = (value: unknown) => {
  if (value === undefined) return 100;
  if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > 300) throw new PracticeError('limit 需为 1–300 的整数。');
  return Number(value);
};
const offset = (value: unknown) => {
  if (value === undefined) return 0;
  if (!Number.isInteger(value) || Number(value) < 0) throw new PracticeError('offset 需为非负整数。');
  return Number(value);
};

export const momentTools: Tool[] = [
  {
    name: 'moments_list', title: '查看闪光点', annotations: read,
    description: `The owner's private notes, newest first, with the monthly look-backs. Kinds: ${kindHelp}. look_back is how a decision looks now: same, different or unsure, with look_back_note in the owner's words; look_back_past holds earlier look-backs, oldest first. In monthly answers "forgot" means the owner cannot remember and "absent" that it did not come up. Neither of those, nor a missing key, means "none".`,
    inputSchema: schema({ from: str('First day, YYYY-MM-DD.', day), to: str('Last day, YYYY-MM-DD.', day), kind: str(kindHelp, { enum: kinds }), search: str('Text to look for in a note or its answers.'),
      limit: { type: 'integer', minimum: 1, maximum: 300, description: 'Default 100.' }, offset: { type: 'integer', minimum: 0 } }),
    async run(service, args) {
      const { today, moments, months } = await new MomentService(service.db, service.clock).list();
      const from = String(args.from ?? ''), to = String(args.to ?? '9999-12-31'), query = String(args.search ?? '').trim().toLowerCase();
      const found = moments.filter(note => note.happened_on >= from && note.happened_on <= to && (!args.kind || note.kind === args.kind)
        && (!query || [note.text, ...followUps.map(key => note[key]), note.look_back_note, ...note.look_back_past.map(past => past.note)].join('\n').toLowerCase().includes(query)));
      const start = offset(args.offset);
      return { today, total: found.length, notes: found.slice(start, start + limit(args.limit)).map(shown),
        months: months.filter(value => value.month >= from.slice(0, 7) && value.month <= to.slice(0, 7)).map(({ month, answers }) => ({ month, answers })) };
    },
  },
  {
    name: 'moments_add', title: '记一条闪光点', annotations: write,
    description: 'Adds one note in the owner\'s own words. The page marks it as written by AI. Leave out every field the owner did not talk about. A note always carries the day it is added; when it is about another day, say so in the text.',
    inputSchema: schema({ text: str('What happened, in the owner\'s words. One sentence is enough.', { maxLength: 10000 }), kind: str(`${kindHelp}. Leave out when unclear.`, { enum: kinds }),
      context: str('What the situation was.'), hard: str('What made it hard.'), did: str('What the owner did.'), later: str('What happened afterwards.'), care: str('What mattered most to the owner at the time.') }, ['text']),
    async run(service, args) {
      return { note: shown(await new MomentService(service.db, service.clock).add({ ...args, id: crypto.randomUUID() }, 'ai')) };
    },
  },
];
