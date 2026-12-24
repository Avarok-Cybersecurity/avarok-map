// Daily downloads per package, with known answers; Docker's come from snapshots.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DOCKER_GAP, packageDownloads } from '../src/model.mjs';

const snap = (pairs) => pairs.map(([day, value]) => ({ day, value }));
const docker = (pulls, endDay) => packageDownloads('docker', { downloads: [], pulls_total: snap(pulls) }, endDay);

test('Docker: not available with no collection or with one', () => {
  assert.deepEqual(docker([], '2026-12-23'), { series: null, gap: DOCKER_GAP });
  assert.deepEqual(docker([['2026-12-20', 100]], '2026-12-23'), { series: null, gap: DOCKER_GAP });
});

test('Docker: each day is its snapshot minus the one before; a missed day counts its pulls on the next', () => {
  const pulls = [['2026-12-20', 100], ['2026-12-21', 130], ['2026-12-23', 190]];
  assert.deepEqual(docker(pulls, '2026-12-23'), { series: snap([['2026-12-21', 30], ['2026-12-22', 0], ['2026-12-23', 60]]), gap: null });
  // A day that is not complete yet is left out.
  assert.deepEqual(docker(pulls, '2026-12-22'), { series: snap([['2026-12-21', 30], ['2026-12-22', 0]]), gap: null });
  // Two collections whose only difference falls on an incomplete day: still not available.
  assert.deepEqual(docker([['2026-12-23', 100], ['2026-12-24', 150]], '2026-12-23'), { series: null, gap: DOCKER_GAP });
});

test('registries with a daily series: zero-filled from the first day, incomplete days left out', () => {
  const rows = { downloads: snap([['2026-12-20', 5], ['2026-12-22', 7], ['2026-12-24', 9]]), pulls_total: [] };
  assert.deepEqual(packageDownloads('crates.io', rows, '2026-12-23'), { series: snap([['2026-12-20', 5], ['2026-12-21', 0], ['2026-12-22', 7], ['2026-12-23', 0]]), gap: null });
  assert.deepEqual(packageDownloads('npm', { downloads: [], pulls_total: [] }, '2026-12-23'), { series: null, gap: null });
});
