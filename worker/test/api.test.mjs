// The API contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import { etagMatches, handle, serve } from '../src/api.mjs';
import { allowAll } from './helpers.mjs';

const DOCS = {
  '/api/city': { etag: '"abc"', built_at: '2026-12-24T12:00:00.000Z', body: '{"city":{}}' },
  '/api/latest': { etag: '"def"', built_at: '2026-12-24T12:00:00.000Z', body: '{"projects":[]}' },
  '/api/projects/leafmark/series': { etag: '"ghi"', built_at: '2026-12-24T12:00:00.000Z', body: '{"project":{}}' },
};
const deps = (over = {}) => ({
  readDocument: async (p) => DOCS[p] ?? null,
  lastBuilt: async () => '2026-12-24T12:00:00.000Z',
  limiter: allowAll,
  ...over,
});
const req = (path, init = {}) => new Request(`https://city.avarok.net${path}`, init);

test('GET serves the document with its ETag, caching and CORS headers', async () => {
  for (const path of Object.keys(DOCS)) {
    const res = await handle(req(path), deps());
    assert.equal(res.status, 200, path);
    assert.equal(await res.text(), DOCS[path].body);
    assert.equal(res.headers.get('etag'), DOCS[path].etag);
    assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.match(res.headers.get('cache-control'), /^public, max-age=300/);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('last-modified'), 'Thu, 24 Dec 2026 12:00:00 GMT');
  }
});

test('If-None-Match answers 304 without a body', async () => {
  const res = await handle(req('/api/city', { headers: { 'if-none-match': 'W/"abc"' } }), deps());
  assert.equal(res.status, 304);
  assert.equal(await res.text(), '');
  assert.equal(res.headers.get('etag'), '"abc"');
  assert.equal((await handle(req('/api/city', { headers: { 'if-none-match': '"old"' } }), deps())).status, 200);
  assert.ok(etagMatches('"x", "abc"', '"abc"'));
  assert.ok(etagMatches('*', '"abc"'));
  assert.ok(!etagMatches(null, '"abc"'));
});

test('HEAD has the headers and no body', async () => {
  const res = await handle(req('/api/latest', { method: 'HEAD' }), deps());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('etag'), '"def"');
  assert.equal(await res.text(), '');
});

test('read-only: every other method is refused; OPTIONS allows GET only', async () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const res = await handle(req('/api/city', { method, body: method === 'DELETE' ? undefined : '{}' }), deps());
    assert.equal(res.status, 405, method);
    assert.equal(res.headers.get('allow'), 'GET, HEAD, OPTIONS');
    assert.equal(res.headers.get('access-control-allow-origin'), null, `${method} carries no CORS grant`);
  }
  const pre = await handle(req('/api/city', { method: 'OPTIONS' }), deps());
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-methods'), 'GET, HEAD');
});

test('rate limiting is per client address and answers 429', async () => {
  const keys = [];
  const limiter = { limit: async ({ key }) => { keys.push(key); return { success: false }; } };
  const res = await handle(req('/api/city', { headers: { 'cf-connecting-ip': '203.0.113.7' } }), deps({ limiter }));
  assert.equal(res.status, 429);
  assert.equal(res.headers.get('retry-after'), '60');
  assert.deepEqual(keys, ['203.0.113.7']);
});

test('unknown paths, bad ids, query strings and missing data', async () => {
  assert.equal((await handle(req('/api/nope'), deps())).status, 404);
  assert.equal((await handle(req('/api/projects/../series'), deps())).status, 404);
  assert.equal((await handle(req('/api/projects/Bad_Id/series'), deps())).status, 404);
  assert.equal((await handle(req('/api/projects/unknown/series'), deps())).status, 404);
  assert.equal((await handle(req('/api/city?x=1'), deps())).status, 400);
  const empty = deps({ readDocument: async () => null, lastBuilt: async () => null });
  const res = await handle(req('/api/city'), empty);
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal((await handle(req('/api/projects/leafmark/series'), empty)).status, 503);
});

test('index and health', async () => {
  const index = await handle(req('/api'), deps());
  assert.deepEqual(Object.keys(JSON.parse(await index.text()).endpoints), ['/api/city', '/api/latest', '/api/projects/{id}/series', '/api/health', '/']);
  // The page itself is a static asset; a path the assets do not hold reaches the Worker and is a 404.
  assert.equal((await handle(req('/'), deps())).status, 404);
  const health = await handle(req('/api/health'), deps());
  assert.deepEqual(JSON.parse(await health.text()), { ok: true, built_at: '2026-12-24T12:00:00.000Z' });
  assert.equal(health.headers.get('cache-control'), 'no-store');
});

test('a failure inside becomes a generic 500 that reveals nothing', async () => {
  const secret = 'SECRET-TOKEN-VALUE';
  const leaky = deps({ readDocument: async () => { throw new Error(secret); }, lastBuilt: async () => { throw new Error(secret); } });
  const quiet = console.error;
  console.error = () => {};
  try {
    for (const path of ['/api/health', '/api/city']) {
      const res = await serve(req(path), leaky);
      assert.equal(res.status, 500, path);
      const text = await res.text();
      assert.deepEqual(JSON.parse(text), { error: 'internal error' });
      assert.ok(!text.includes(secret), path);
    }
  } finally {
    console.error = quiet;
  }
});
