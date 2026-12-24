import test from 'node:test';
import assert from 'node:assert/strict';
import { figures, checkFigures, parsePinnedSource } from '../lib/city/figures.mjs';

test('figures normalise × and x, – and -, and ignore dimensions, hex and versions', () => {
  assert.deepEqual(figures('15.8× faster than html2text 2025.4.15'), ['15.8x']);
  assert.deepEqual(figures('1.17×–2.21× faster'), ['1.17x-2.21x']);
  assert.deepEqual(figures('2.8-7x faster, a 2048×1536 image, 0x1F, 12%'), ['12%', '2.8-7x']);
  assert.deepEqual(figures('no numbers here'), []);
});

test('pinned sources need a full SHA', () => {
  assert.deepEqual(parsePinnedSource(`https://github.com/o/r/blob/${'b'.repeat(40)}/docs/BENCH.md#x`), { repo: 'o/r', sha: 'b'.repeat(40), path: 'docs/BENCH.md' });
  assert.equal(parsePinnedSource('https://github.com/o/r/blob/main/README.md'), null);
});

const SRC = `https://github.com/o/r/blob/${'c'.repeat(40)}/README.md`;
const city = (text) => ({ projects: [{ id: 'p', headline: { text, source: SRC }, replaces: [] }] });

test('a figure in the cited file passes; one that is not there fails', () => {
  assert.deepEqual(checkFigures(city('15.8× faster'), { [SRC]: { figures: ['15.8x'] } }), []);
  assert.match(checkFigures(city('16× faster'), { [SRC]: { figures: ['15.8x'] } })[0], /16x not found/);
  assert.match(checkFigures(city('16× faster'), {})[0], /was not collected/);
  assert.deepEqual(checkFigures(city('A library'), {}), []);
});
