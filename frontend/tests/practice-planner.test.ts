import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, daysBetween, planDay, planItems, PracticeError, type PracticeItem } from '../features/practice/domain.ts';

const item = (id: string, code: string, group_id: string, question_number: number): PracticeItem => ({
  id, code, question_number, group_id, prompt: id, outline: '', script: '', reference_url: '',
  question_type: '', starred: 0, archived: 0, sort_order: 0, revision: 0, today_count: 0, current_rating: null,
  latest_id: null, latest_rating: null, last_rated_at: null, total_count: 0, fluent_count: 0, shaky_count: 0, unknown_count: 0, scored_count: 0,
});
const items = [item('deep', 'SA01', 'a', 1), item('a1', 'A01', 'a', 2), item('b1', 'B01', 'b', 3), item('c1', 'C01', 'c', 4)];
const groups = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

test('plan questions list modules in bank order with deep dives last, then pasted codes once', () => {
  assert.deepEqual(planItems({ group_ids: '["b","a"]', source: 'C01\nA01\nmissing' }, items, groups).map(value => value.id), ['a1', 'deep', 'b1', 'c1']);
  assert.deepEqual(planItems({ group_ids: 'not json', source: 'B01' }, items, groups).map(value => value.id), ['b1']);
});

test('study-day arithmetic and date validation', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(daysBetween('2026-12-04', '2026-12-10'), 6);
  assert.equal(daysBetween('2026-12-04', '2026-12-01'), -3);
  assert.equal(planDay('2028-02-29'), '2028-02-29');
  for (const bad of ['2026-02-30', '2026-13-01', '20261201', '', null]) assert.throws(() => planDay(bad), PracticeError);
});
