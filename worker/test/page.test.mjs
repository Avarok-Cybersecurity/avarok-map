// The page's own route: a compressed copy for whoever accepts Brotli, the plain file for the rest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { servePage } from '../src/page.mjs';

const PAGE = 'https://city.example/';
function assets() {
  const asked = [];
  return {
    asked,
    fetch: async (r) => {
      asked.push(new URL(r.url).pathname);
      if (r.headers.get('if-none-match') === '"e"') return new Response(null, { status: 304, headers: { etag: '"e"' } });
      return new Response(new URL(r.url).pathname, { headers: { etag: '"e"', 'cache-control': 'public, max-age=300, no-transform', 'content-type': 'application/octet-stream' } });
    },
  };
}
const ask = (encoding, headers = {}, init = {}) => new Request(PAGE, { ...init, headers: { ...(encoding === null ? {} : { 'accept-encoding': encoding }), ...headers } });

test('a browser that takes Brotli gets the compressed copy, as HTML, with the headers of the page', async () => {
  const a = assets();
  const res = await servePage(ask('gzip, deflate, br, zstd'), a);
  assert.deepEqual(a.asked, ['/index.html.br']);
  assert.equal(res.headers.get('content-encoding'), 'br');
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(res.headers.get('vary'), 'Accept-Encoding');
  assert.match(res.headers.get('cache-control'), /no-transform/);
});

test('without Brotli the file goes out as it is', async () => {
  for (const encoding of [null, 'gzip', 'br;q=0', 'br; q=0.0', 'brotli']) {
    const a = assets();
    const res = await servePage(ask(encoding), a);
    assert.deepEqual(a.asked, ['/'], String(encoding));
    assert.equal(res.headers.get('content-encoding'), null);
    assert.equal(res.headers.get('vary'), 'Accept-Encoding');
  }
  assert.equal((await servePage(ask('br;q=0.5'), assets())).headers.get('content-encoding'), 'br');
});

test("the visitor's own Accept-Encoding counts, not the one Cloudflare rewrote", async () => {
  const request = ask('gzip, br');
  Object.defineProperty(request, 'cf', { value: { clientAcceptEncoding: 'gzip' } });
  assert.equal((await servePage(request, assets())).headers.get('content-encoding'), null);
});

test('a page the browser already has is not sent again', async () => {
  const res = await servePage(ask('br', { 'if-none-match': '"e"' }), assets());
  assert.equal(res.status, 304);
  assert.equal(res.body, null);
});

test('only reading gets the copy; anything else is for the file server to refuse', async () => {
  const a = assets();
  await servePage(ask('br', {}, { method: 'POST', body: 'x' }), a);
  assert.deepEqual(a.asked, ['/']);
});
