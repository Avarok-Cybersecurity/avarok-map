// Keeps a precomputed document at the edge for a few minutes, so that a visit
// does not wait for the database. Only the document is kept: rate limit, ETag
// answers and headers are still worked out for every request (api.mjs).
// deps: { cache: { match(key), put(key, response) }, origin, defer(promise) }.
const MAX_AGE_S = 300; // as long as DATA_CACHE in api.mjs lets a browser keep it
const BUILT_AT = 'x-built-at';

export function cachedReader(read, { cache, origin, defer }) {
  return async (path) => {
    const key = `${origin}/_document${path}`;
    const hit = await cache.match(key);
    if (hit) return { body: await hit.text(), etag: hit.headers.get('etag'), built_at: hit.headers.get(BUILT_AT) };
    const doc = await read(path);
    if (doc !== null) {
      const headers = { etag: doc.etag, [BUILT_AT]: String(doc.built_at), 'cache-control': `public, max-age=${MAX_AGE_S}`, 'content-type': 'application/json; charset=utf-8' };
      defer(cache.put(key, new Response(doc.body, { headers })));
    }
    return doc;
  };
}
