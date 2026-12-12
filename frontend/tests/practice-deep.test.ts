import assert from 'node:assert/strict';
import test from 'node:test';
import { codeCategory, filterItems, isDeepDive, listItems, practiceQueue, type Dashboard, type PracticeGroup, type PracticeItem } from '../features/practice/domain.ts';
import { parseImport } from '../features/practice/import-format.ts';
import { planImport } from '../features/practice/import-plan.ts';

const group = (id: string, name: string, archived = 0): PracticeGroup => ({ id, name, archived, set_id: 'sample', sort_order: 0 });
const item = (id: string, group_id: string, code: string): PracticeItem => ({ id, group_id, code, prompt: `Fictional ${id}`, question_number: 1, outline: '', script: '', question_type: '', reference_url: '', archived: 0, starred: 1, sort_order: 0, revision: 1, today_count: 0, current_rating: null, latest_id: null, latest_rating: null, last_rated_at: null, total_count: 0, fluent_count: 0, shaky_count: 0, unknown_count: 0, scored_count: 0 });
const dashboard = (groups: PracticeGroup[], items: PracticeItem[] = []): Dashboard => ({ companies: [], companyItems: [], companySetId: '', interviews: [], plans: [], templates: [], groups, items, sets: [{ id: 'sample', name: 'Fictional set' }], setId: 'sample', setIds: ['sample'], day: '2026-12-01', dailyGoal: 5 });
const plain = (code: string) => `${code}\nFictional ${code}\n经历行动型`;

test('plain deep-dive codes use the second letter, with declarations, headers and TSV', () => {
  const parsed = parseImport(`对应主干大类\n深挖新编号\nA. Fictional alpha\n${plain('SA01')}\n${plain('SA01-2')}\nsf3\tFictional F\t判断选择型\t\n${plain('S1-01')}`);
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.groups.map(group => [group.name, group.prefix, group.items.map(item => item.code)]), [
    ['A. Fictional alpha', undefined, ['SA01', 'SA01-2']], ['F', 'F', ['sf3']], ['S', 'S', ['S1-01']],
  ]);
  assert.deepEqual(parseImport('对应主干大类\t深挖新编号\nSA2\tFictional\t经历行动型\t').errors, []);
  for (const code of ['SA01', 'sf3', 'SA01-2']) assert.equal(isDeepDive(code), true);
  for (const code of ['A01', 'S1-01', 'SA', 'SSA01']) assert.equal(isDeepDive(code), false);
  assert.equal(codeCategory('S1-01'), 'S');
  assert.equal(codeCategory('sf3'), 'F');
  assert.equal(codeCategory('SA01x'), '');
});

test('undefined letters prefer prefixed categories, then unique code holders, with line errors', () => {
  const a = group('a', 'Fictional alpha'), b = group('b', 'Fictional beta');
  const parsed = parseImport(plain('SA02'));
  for (const code of ['A01', 'sa01']) {
    const plan = planImport(parsed, dashboard([a], [item('seed', 'a', code)]));
    assert.deepEqual(plan.errors, []); assert.equal(plan.writes[0].group_id, 'a');
  }
  const prefixed = group('p', 'A. Fictional prefix');
  assert.equal(planImport(parsed, dashboard([a, prefixed], [item('seed', 'a', 'A01')])).writes[0].group_id, 'p');
  for (const existing of [dashboard([a]), dashboard([{ ...a, archived: 1 }], [item('seed', 'a', 'A01')]), dashboard([a, b], [item('one', 'a', 'A01'), item('two', 'b', 'SA01')]), dashboard([prefixed, group('p2', 'A. Fictional other')])]) {
    assert.equal(planImport(parsed, existing).errors[0].line, 1);
  }
  const archivedPrefix = planImport(parsed, dashboard([{ ...prefixed, archived: 1 }, a], [item('seed', 'a', 'A01')]));
  assert.match(archivedPrefix.errors[0].message, /归档/u);
  assert.equal(planImport(parseImport(plain('S1-02')), dashboard([a], [item('seed', 'a', 'S1-01')])).writes[0].group_id, 'a');
});

test('all import formats reuse unique bare category names, prefer exact names and reject ambiguity', () => {
  const formats = (name: string) => [`# ${name}\nQ: Fictional question`, JSON.stringify([{ category: name, question: 'Fictional question' }]), `${name}\n${plain('SA01')}`];
  for (const source of formats('A. Fictional name')) {
    const plan = planImport(parseImport(source), dashboard([group('a', 'Fictional name')]));
    assert.deepEqual(plan.errors, []); assert.equal(plan.newGroups.length, 0); assert.equal(plan.writes[0].group_id, 'a');
  }
  for (const name of ['Fictional name', 'B. Fictional name']) {
    const plan = planImport(parseImport(`# ${name}\nQ: Fictional question`), dashboard([group('a', 'A. Fictional name')]));
    assert.deepEqual(plan.errors, []); assert.equal(plan.writes[0].group_id, 'a');
  }
  const parsed = parseImport('# Fictional name\nQ: Fictional question');
  const candidates = [group('a', 'A. Fictional name'), group('b', 'B. Fictional name')];
  assert.equal(planImport(parsed, dashboard(candidates)).errors[0].line, 1);
  assert.equal(planImport(parsed, dashboard([...candidates, group('exact', 'Fictional name')])).writes[0].group_id, 'exact');
  assert.match(planImport(parsed, dashboard([group('a', 'A. Fictional name', 1)])).errors[0].message, /归档/u);
});

test('list visibility and stable per-category order feed filters and sequential practice without mutating data', () => {
  const groups = [group('b', 'Fictional beta'), group('a', 'Fictional alpha'), group('c', 'Fictional hidden')];
  const items = [item('ad1', 'a', 'SA01'), item('b1', 'b', 'B02'), item('a1', 'a', 'A02'), item('bd', 'b', 'sB1'), item('a2', 'a', 'A01'), item('ad2', 'a', 'SA02'), item('cd', 'c', 'SC1')];
  const snapshot = structuredClone(items);
  const hidden = listItems(items, groups, false), shown = listItems(items, groups, true);
  assert.deepEqual(hidden.map(item => item.id), ['b1', 'a1', 'a2']);
  assert.deepEqual(shown.map(item => item.id), ['b1', 'bd', 'a1', 'a2', 'ad1', 'ad2', 'cd']);
  assert.equal(filterItems(hidden, '', 'all', 'SA01').length, 0);
  assert.equal(filterItems(hidden, 'c', 'all', '').length, 0);
  assert.deepEqual(filterItems(hidden, 'a', 'starred', '').map(item => item.id), ['a1', 'a2']);
  assert.deepEqual(practiceQueue(filterItems(shown, 'a', 'unfinished', ''), false), ['a1', 'a2', 'ad1', 'ad2']);
  assert.deepEqual(items, snapshot);
});
