// The page itself. Cloudflare must add nothing to it (no-transform in _headers),
// and so it does not compress it either: the build's Brotli copy is served to
// whoever accepts one, and everyone else gets the file as it is.
const COMPRESSED = '/index.html.br';

// Cloudflare rewrites Accept-Encoding on the way in; the visitor's own is in cf.
const accepts = (request) => request.cf?.clientAcceptEncoding ?? request.headers.get('accept-encoding') ?? '';
const takesBrotli = (request) => accepts(request).split(',').some((e) => /^\s*br\s*(;\s*q=(?!0(\.0*)?\s*$).*)?$/i.test(e));

// assets: { fetch(request) }, the built files.
export async function servePage(request, assets) {
  const read = request.method === 'GET' || request.method === 'HEAD';
  const compressed = read && takesBrotli(request);
  const known = request.headers.get('if-none-match');
  const asked = compressed
    ? new Request(new URL(COMPRESSED, request.url), { method: request.method, headers: known === null ? {} : { 'if-none-match': known } })
    : request;
  const file = await assets.fetch(asked);
  const headers = new Headers(file.headers);
  headers.set('vary', 'Accept-Encoding');
  if (!compressed || (file.status !== 200 && file.status !== 304)) return new Response(file.body, { status: file.status, headers });
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('content-encoding', 'br');
  return new Response(file.body, { status: file.status, headers, encodeBody: 'manual' });
}
