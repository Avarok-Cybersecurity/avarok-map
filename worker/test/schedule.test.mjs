// The page's drawing steps: in order, one per task, and all at once on demand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pieces, stepper } from '../public/schedule.js';

test('each step gets a task of its own, in order', async () => {
  const log = [];
  const s = stepper(async () => void log.push('pause'));
  s.add(() => log.push('a'), () => log.push('b'));
  s.add(() => log.push('c'));
  await s.run();
  assert.deepEqual(log, ['a', 'pause', 'b', 'pause', 'c', 'pause']);
});

test('a flush in the middle draws the rest once, and the run ends', async () => {
  const log = [];
  const s = stepper(async () => { if (log.length === 1) s.flush(); });
  s.add(() => log.push('a'), () => log.push('b'), () => log.push('c'));
  await s.run();
  assert.deepEqual(log, ['a', 'b', 'c']);
});

test('a failing step is not swallowed', async () => {
  const s = stepper(async () => {});
  s.add(() => { throw new Error('no such section'); });
  await assert.rejects(s.run(), /no such section/);
});

test('pieces keep every entry, in order', () => {
  assert.deepEqual(pieces([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(pieces([], 2), []);
});
