import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cachedReader } from '../src/document-cache.mjs';

const DOC = { body: '{"a":"ü"}', etag: '"e1"', built_at: '2027-01-01T05:30:23.000Z' };
function setup(answer) {
  const kept = new Map(); const pending = []; let reads = 0;
  const cache = { match: async (k) => kept.get(k)?.clone(), put: async (k, r) => void kept.set(k, r) };
  const read = cachedReader(async () => { reads += 1; return answer(reads); }, { cache, origin: 'https://city.example', defer: (p) => pending.push(p) });
  return { read, kept, settle: () => Promise.all(pending), reads: () => reads };
}

test('the second reader gets the same document without the database', async () => {
  const s = setup(() => DOC);
  assert.deepEqual(await s.read('/api/city'), DOC);
  await s.settle();
  assert.deepEqual(await s.read('/api/city'), DOC);
  assert.equal(s.reads(), 1);
});

test('each path has its own document, kept for five minutes', async () => {
  const s = setup((n) => ({ ...DOC, etag: `"e${n}"` }));
  await s.read('/api/city'); await s.read('/api/latest'); await s.settle();
  assert.equal((await s.read('/api/city')).etag, '"e1"');
  assert.equal((await s.read('/api/latest')).etag, '"e2"');
  for (const r of s.kept.values()) assert.equal(r.headers.get('cache-control'), 'public, max-age=300');
});

test('a document that is not there yet is asked for again', async () => {
  const s = setup((n) => (n === 1 ? null : DOC));
  assert.equal(await s.read('/api/city'), null);
  await s.settle();
  assert.deepEqual(await s.read('/api/city'), DOC);
});
