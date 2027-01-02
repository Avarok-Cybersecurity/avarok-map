// Worker entry: the HTTP API, the page and the scheduled collector. Wiring
// only; the logic lives in api.mjs, page.mjs and collect.mjs.
import { serve } from './api.mjs';
import { readConfig, runCollection } from './collect.mjs';
import { cachedReader } from './document-cache.mjs';
import { servePage } from './page.mjs';
import { lastBuilt, readDocument } from './store.mjs';

export default {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname === '/') return servePage(request, env.ASSETS);
    return serve(request, {
      readDocument: cachedReader((path) => readDocument(env.DB, path), {
        cache: caches.default,
        origin: new URL(request.url).origin,
        defer: (p) => ctx.waitUntil(p),
      }),
      lastBuilt: () => lastBuilt(env.DB),
      limiter: env.LIMITER,
    });
  },

  async scheduled(controller, env) {
    const result = await runCollection({ db: env.DB, fetcher: fetch, nowMs: controller.scheduledTime, config: readConfig(env) });
    const failed = result.ran.filter((r) => !r.ok);
    console.log(JSON.stringify({
      collected: result.ran.length,
      failed: failed.map((f) => `${f.task}: ${f.error}`),
      catalog_error: result.catalogError,
      documents: result.documents,
    }));
  },
};
