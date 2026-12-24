import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveStatus, resolveStatus, computeAsOf, daysBetween } from '../lib/build/status.mjs';

const base = { published: false, deployed: false, released: false, lastCommitDate: '2026-12-20', asOf: '2026-12-24', windowDays: 14 };

test('nothing published, released or deployed is pending', () => {
  assert.equal(deriveStatus(base).status, 'pending');
});

test('each launch signal alone makes a project launched or active', () => {
  for (const signal of ['published', 'deployed', 'released']) {
    assert.equal(deriveStatus({ ...base, [signal]: true }).status, 'active', signal);
    assert.equal(deriveStatus({ ...base, [signal]: true, lastCommitDate: '2026-01-01' }).status, 'launched', signal);
  }
});

test('the active window is inclusive and measured from asOf, not the clock', () => {
  assert.equal(deriveStatus({ ...base, published: true, lastCommitDate: '2026-12-10' }).status, 'active');
  assert.equal(deriveStatus({ ...base, published: true, lastCommitDate: '2026-12-09' }).status, 'launched');
});

test('a pending project with recent commits is still pending', () => {
  assert.equal(deriveStatus({ ...base, lastCommitDate: '2026-12-24' }).status, 'pending');
});

test('a city.yaml override beats derivation', () => {
  const derived = { status: 'pending', reason: 'r' };
  assert.deepEqual(resolveStatus({ override: 'launched', derived }), { status: 'launched', source: 'city', reason: 'set in city.yaml' });
  assert.equal(resolveStatus({ override: null, derived }).source, 'derived');
});

test('asOf is the newest commit date; dates are whole UTC days', () => {
  assert.equal(computeAsOf(['2026-11-01', null, '2026-12-24', '2026-12-01']), '2026-12-24');
  assert.throws(() => computeAsOf([null]));
  assert.equal(daysBetween('2026-12-10', '2026-12-24'), 14);
});
