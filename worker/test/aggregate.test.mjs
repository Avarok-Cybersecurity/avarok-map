// Known answers, worked by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, cumulative, deltas, growth, sumSeries, sumWindow, topMovers, zeroFill } from '../src/aggregate.mjs';

const s = (start, values) => values.map((value, i) => ({ day: addDays(start, i), value }));

test('addDays crosses months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('zeroFill fills gaps and both ends with 0', () => {
  assert.deepEqual(zeroFill([{ day: '2026-01-02', value: 5 }], '2026-01-01', '2026-01-03').map((p) => p.value), [0, 5, 0]);
  assert.throws(() => zeroFill([{ day: '2026-01-02', value: 1 }, { day: '2026-01-01', value: 1 }], '2026-01-01', '2026-01-02'), /sorted/);
});

test('cumulative is the running total', () => {
  assert.deepEqual(cumulative(s('2026-01-01', [3, 0, 4, 1])).map((p) => p.value), [3, 3, 7, 8]);
});

test('sumWindow counts exactly the last N days ending on endDay', () => {
  const x = s('2026-01-01', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); // Jan 1..10
  assert.equal(sumWindow(x, '2026-01-10', 7), 4 + 5 + 6 + 7 + 8 + 9 + 10);
  assert.equal(sumWindow(x, '2026-01-10', 1), 10);
  assert.equal(sumWindow(x, '2026-01-03', 7), 1 + 2 + 3);
});

test('week over week and 30-day growth', () => {
  const x = s('2026-01-01', [...Array(7).fill(10), ...Array(7).fill(15)]); // 70 then 105
  assert.deepEqual(growth(x, '2026-01-14', 7), { days: 7, current: 105, previous: 70, change: 0.5 });
  assert.deepEqual(growth(s('2026-01-01', [0, 0, 0, 5]), '2026-01-04', 2), { days: 2, current: 5, previous: 0, change: null });
  const month = s('2026-01-01', [...Array(30).fill(2), ...Array(30).fill(1)]);
  assert.deepEqual(growth(month, addDays('2026-01-01', 59), 30), { days: 30, current: 30, previous: 60, change: -0.5 });
});

test('deltas turn running totals into daily increases', () => {
  assert.deepEqual(deltas(s('2026-01-01', [100, 130, 130, 175])), [
    { day: '2026-01-02', value: 30 }, { day: '2026-01-03', value: 0 }, { day: '2026-01-04', value: 45 },
  ]);
});

test('sumSeries adds pointwise over the union of days', () => {
  assert.deepEqual(sumSeries([s('2026-01-01', [1, 2]), s('2026-01-02', [10, 20])]), s('2026-01-01', [1, 12, 20]));
});

test('top movers rank by absolute 7-day change, leave out the unmoved, break ties by id', () => {
  const flat = s('2026-01-01', Array(14).fill(3));
  const up = s('2026-01-01', [...Array(7).fill(1), ...Array(7).fill(4)]); // +21
  const down = s('2026-01-01', [...Array(7).fill(5), ...Array(7).fill(2)]); // -21
  const small = s('2026-01-01', [...Array(7).fill(1), ...Array(7).fill(2)]); // +7
  const movers = topMovers([{ id: 'flat', series: flat }, { id: 'up', series: up }, { id: 'down', series: down }, { id: 'small', series: small }], '2026-01-14', 2);
  assert.deepEqual(movers.map((m) => [m.id, m.delta]), [['down', -21], ['up', 21]]);
  assert.equal(movers[1].change, 3);
});
