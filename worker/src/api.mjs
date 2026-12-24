// The read-only HTTP API. GET and HEAD only; every data response is a
// precomputed document (store.mjs) served with its ETag. I/O comes in as deps:
// { readDocument(path), lastBuilt(), limiter: { limit({ key }) } }.
import { SOURCE } from './documents.mjs';

const PROJECT_SERIES = /^\/api\/projects\/([a-z0-9][a-z0-9-]*)\/series$/;
const DATA_CACHE = 'public, max-age=300, stale-while-revalidate=600';

const BASE_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
};

const INDEX = JSON.stringify({
  description: 'Download, star, reverse-dependency and release statistics for the projects in avarok-map. Read-only.',
  source: SOURCE,
  endpoints: {
    '/api/city': 'City totals, per-registry breakdown, top movers, releases',
    '/api/latest': 'Latest figures per project, with each figure\'s source and age',
    '/api/projects/{id}/series': 'Daily history for one project',
    '/api/health': 'When the data was last rebuilt',
    '/': 'The city page, drawn from /api/city',
  },
});

function respond(method, status, body, headers) {
  const h = new Headers({ ...BASE_HEADERS, ...headers });
  if (body !== null && !h.has('content-type')) h.set('content-type', 'application/json; charset=utf-8');
  if (method === 'GET' || method === 'HEAD') h.set('access-control-allow-origin', '*');
  return new Response(method === 'HEAD' || body === null ? null : body, { status, headers: h });
}

const error = (method, status, message, headers = {}) =>
  respond(method, status, JSON.stringify({ error: message }), { 'cache-control': 'no-store', ...headers });

// True when an If-None-Match header names this ETag (weak or strong, or *).
export function etagMatches(header, etag) {
  if (header === null) return false;
  return header.split(',').map((s) => s.trim().replace(/^W\//, '')).some((t) => t === '*' || t === etag);
}

// The entry point: any failure becomes a generic 500; details go to the log only.
export async function serve(request, deps) {
  try {
    return await handle(request, deps);
  } catch (e) {
    console.error('request failed:', e);
    return error(request.method, 500, 'internal error');
  }
}

export async function handle(request, deps) {
  const method = request.method;
  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { ...BASE_HEADERS, 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD', 'access-control-max-age': '86400', allow: 'GET, HEAD, OPTIONS' },
    });
  }
  if (method !== 'GET' && method !== 'HEAD') return error(method, 405, 'read-only: use GET', { allow: 'GET, HEAD, OPTIONS' });

  const key = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const { success } = await deps.limiter.limit({ key });
  if (!success) return error(method, 429, 'too many requests', { 'retry-after': '60' });

  const url = new URL(request.url);
  if (url.search !== '') return error(method, 400, 'no query parameters are accepted');
  const path = url.pathname;

  if (path === '/api' || path === '/api/') return respond(method, 200, INDEX, { 'cache-control': 'public, max-age=3600' });
  if (path === '/api/health') {
    const builtAt = await deps.lastBuilt();
    return respond(method, 200, JSON.stringify({ ok: true, built_at: builtAt }), { 'cache-control': 'no-store' });
  }
  if (path !== '/api/city' && path !== '/api/latest' && !PROJECT_SERIES.test(path)) return error(method, 404, 'not found');

  const doc = await deps.readDocument(path);
  if (doc === null) {
    if (PROJECT_SERIES.test(path) && (await deps.lastBuilt()) !== null) return error(method, 404, 'no such project');
    return error(method, 503, 'no data collected yet; the first collection runs within 15 minutes of deploy', { 'retry-after': '900' });
  }
  const headers = { etag: doc.etag, 'cache-control': DATA_CACHE, 'last-modified': new Date(doc.built_at).toUTCString() };
  if (etagMatches(request.headers.get('if-none-match'), doc.etag)) return respond(method, 304, null, headers);
  return respond(method, 200, doc.body, headers);
}
