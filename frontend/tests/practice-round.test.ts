import assert from 'node:assert/strict';
import test from 'node:test';
import { roundSummary, type Rating } from '../features/practice/domain.ts';

test('round summary excludes untouched, note-only and removed questions', () => {
  assert.deepEqual(roundSummary(['untouched', 'note', 'rated'], {
    note: {}, rated: { rating: 'shaky', order: 0 }, removed: { rating: 'unknown', order: 1 },
  }), {
    rated: ['rated'], remaining: ['untouched', 'note'],
    counts: { fluent: 0, shaky: 1, unknown: 0 }, weak: ['rated'],
  });
});

test('round summary keeps first practice order and latest ratings after revisiting or shuffling', () => {
  const visits: Record<string, { rating?: Rating; order?: number }> = {
    b: { rating: 'unknown', order: 0 }, a: { rating: 'shaky', order: 1 }, c: { rating: 'fluent', order: 2 },
  };
  visits.b = { ...visits.b, rating: 'fluent' };
  const summary = roundSummary(['c', 'a', 'remaining', 'b'], visits);
  assert.deepEqual(summary, {
    rated: ['b', 'a', 'c'], remaining: ['remaining'],
    counts: { fluent: 2, shaky: 1, unknown: 0 }, weak: ['a'],
  });
  assert.deepEqual(roundSummary(['b', 'a', 'c'], visits).remaining, []);
});

test('empty rounds have zero counts and retain the queue order for continuing', () => {
  assert.deepEqual(roundSummary(['c', 'b', 'a'], {}), {
    rated: [], remaining: ['c', 'b', 'a'],
    counts: { fluent: 0, shaky: 0, unknown: 0 }, weak: [],
  });
  assert.deepEqual(roundSummary([], {}).remaining, []);
});

test('weak retries retain queue order for custom practice even when ratings happened out of order', () => {
  const summary = roundSummary(['a', 'b', 'c'], {
    b: { rating: 'unknown', order: 0 }, a: { rating: 'shaky', order: 1 }, c: { rating: 'fluent', order: 2 },
  });
  assert.deepEqual(summary.rated, ['b', 'a', 'c']);
  assert.deepEqual(summary.weak, ['a', 'b']);
});
