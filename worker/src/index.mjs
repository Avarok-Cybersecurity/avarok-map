// Worker entry: the HTTP API and the scheduled collector. Wiring only; the
// logic lives in api.mjs and collect.mjs.
import { serve } from './api.mjs';
import { readConfig, runCollection } from './collect.mjs';
import { lastBuilt, readDocument } from './store.mjs';

export default {
  async fetch(request, env) {
    return serve(request, {
      readDocument: (path) => readDocument(env.DB, path),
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
