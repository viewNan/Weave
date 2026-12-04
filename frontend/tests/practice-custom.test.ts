import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCodeList, type PracticeItem } from '../features/practice/domain.ts';

const item = (id: string, code: string, question_number: number): PracticeItem => ({
  id, code, question_number, group_id: 'group', prompt: `Question ${id}`, outline: '', script: '', reference_url: '',
  question_type: '', starred: 0, archived: 0, sort_order: 0, revision: 0, today_count: 0, current_rating: null,
  latest_id: null, latest_rating: null, last_rated_at: null, total_count: 0, fluent_count: 0, shaky_count: 0, unknown_count: 0, scored_count: 0,
});
const items = [item('a', 'E01', 1), item('b', 'SA01', 12), item('c', '', 3)];

test('custom codes keep pasted order, deduplicate by item and preserve the inputs', () => {
  const before = structuredClone(items);
  const result = parseCodeList('q0003\nsa01\nE01\nQ0012\ne01', items);
  assert.deepEqual(result, { matched: [items[2], items[1], items[0]], unmatched: [] });
  assert.deepEqual(items, before);
  assert.equal(result.matched[0], items[2]);
});

test('custom codes ignore empty/fence lines and accept all list markers and trailing text', () => {
  for (const marker of ['', '- ', '* ', '• ', '1. ', '2) ', '3、', '4、 ']) {
    for (const suffix of ['', ' question text', '：题目', ', question', ': question', '，题目', '\tquestion']) {
      assert.deepEqual(parseCodeList(`\n\x60\x60\x60text\r\n  ${marker}e01${suffix}  \r\n\x60\x60\x60\n`, items),
        { matched: [items[0]], unmatched: [] }, `${marker} / ${suffix}`);
    }
  }
});

test('custom codes try the whole line before its first token and own codes before fixed numbers', () => {
  const bank = [...items, item('whole', 'E01 special', 4), item('own', 'Q0001', 5), item('duplicate', 'e01', 6)];
  assert.deepEqual(parseCodeList('E01 special\nQ0001\nE01 more text', bank).matched, [bank[3], bank[4], items[0]]);
  assert.deepEqual(parseCodeList('E01\nQ0006', bank).matched, [items[0], bank[5]]);
});

test('custom codes report unmatched original lines while allowing valid ones', () => {
  assert.deepEqual(parseCodeList('  - missing text  \nSA01\nunknown：text', items),
    { matched: [items[1]], unmatched: ['- missing text', 'unknown：text'] });
  assert.deepEqual(parseCodeList(' \n\x60\x60\x60\n', items), { matched: [], unmatched: [] });
  assert.deepEqual(parseCodeList('E01', []), { matched: [], unmatched: ['E01'] });
});
