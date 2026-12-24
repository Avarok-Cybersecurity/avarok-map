// One scheduled collection: reload the catalog from avarok-map (projects.json
// for what is tracked, portfolio.json for presentation), run the tasks that
// are due within the per-run budgets, then rebuild the documents the API
// serves. I/O comes in as `db` and `fetcher`.
import { portfolioPresentation, projectsFile } from './parse.mjs';
import { KINDS, PAGE_SIZE, plan, retryAt, tasksFor, trackedPackages, utcDay, waitingSources } from './tasks.mjs';
import { buildModel } from './model.mjs';
import { documentsFrom, etagOf } from './documents.mjs';
import * as store from './store.mjs';

const MAP = 'https://raw.githubusercontent.com/Avarok-Cybersecurity/avarok-map/';
// Subrequests a run spends outside its tasks: projects.json and portfolio.json.
const FIXED_SUBREQUESTS = 2;
// Tasks one source gets per run, so its requests spread across the day's
// runs instead of arriving together (GitHub allows 60 an hour to an
// unauthenticated address, and Workers share addresses).
const PER_SOURCE_TASKS = 4;

// A refused request: its status, and when the source said to try again
// (epoch ms) if it was a rate limit.
class HttpError extends Error {
  constructor(status, host, retryAtMs) {
    super(`HTTP ${status} from ${host}`);
    this.retryAtMs = retryAtMs;
  }
}

export function readConfig(env) {
  const need = (k) => {
    const v = env[k];
    if (typeof v !== 'string' || v === '') throw new Error(`missing configuration: ${k}`);
    return v;
  };
  const positive = (k) => {
    const n = Number(need(k));
    if (!Number.isInteger(n) || n < 1) throw new Error(`${k} must be a positive integer`);
    return n;
  };
  const subrequestLimit = positive('SUBREQUEST_LIMIT');
  const queryLimit = positive('D1_QUERY_LIMIT');
  const subrequests = subrequestLimit - FIXED_SUBREQUESTS;
  const tasks = Math.floor((queryLimit - store.FIXED_QUERIES) / store.QUERIES_PER_TASK);
  if (subrequests < 1 || tasks < 1) throw new Error('SUBREQUEST_LIMIT or D1_QUERY_LIMIT leaves no room for tasks');
  // The avarok-map commit whose data/ says what to track: a full SHA, so the
  // list changes only when this is moved to a later commit.
  const ref = need('AVAROK_MAP_REF');
  if (!/^[0-9a-f]{40}$/.test(ref)) throw new Error('AVAROK_MAP_REF must be a full commit SHA');
  const projectsUrl = `${MAP}${ref}/data/projects.json`;
  const portfolioUrl = `${MAP}${ref}/data/portfolio.json`;
  // Optional by design: a Worker secret that raises GitHub's limit for
  // unauthenticated requests (60 an hour per address). Without it the GitHub
  // tasks still run, and a refusal is recorded as that task's error.
  const githubToken = typeof env.GITHUB_TOKEN === 'string' && env.GITHUB_TOKEN !== '' ? env.GITHUB_TOKEN : null;
  return { projectsUrl, portfolioUrl, userAgent: need('USER_AGENT'), githubToken, budget: { subrequests, tasks, perSource: PER_SOURCE_TASKS } };
}

async function getJson(fetcher, url, config, accept, nowMs) {
  const github = url.startsWith('https://api.github.com/');
  const headers = { 'user-agent': config.userAgent, accept: accept ?? (github ? 'application/vnd.github+json' : 'application/json') };
  if (github && config.githubToken !== null) headers.authorization = `Bearer ${config.githubToken}`;
  const res = await fetcher(url, { headers, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new HttpError(res.status, new URL(url).host, retryAt(res.status, (h) => res.headers.get(h), nowMs));
  return res.json();
}

// Fetches one task's answer: one page, or pages until a short one. Returns
// the parsed JSON and whether the list is complete.
async function fetchTask(fetcher, kind, t, nowMs, seeded, config) {
  if (kind.pages === 1) return { json: await getJson(fetcher, kind.url(t.key, nowMs, seeded, 1), config, kind.accept, nowMs), complete: true };
  const all = [];
  for (let page = 1; page <= kind.pages; page++) {
    const part = await getJson(fetcher, kind.url(t.key, nowMs, seeded, page), config, kind.accept, nowMs);
    if (!Array.isArray(part)) throw new Error('expected a list');
    all.push(...part);
    if (part.length < PAGE_SIZE) return { json: all, complete: true };
  }
  return { json: all, complete: false };
}

export async function runCollection({ db, fetcher, nowMs, config }) {
  const nowIso = new Date(nowMs).toISOString();
  const today = utcDay(nowMs);
  const states = await store.taskStates(db);

  let catalog = null;
  let catalogError = null;
  try {
    const { as_of, projects } = projectsFile(await getJson(fetcher, config.projectsUrl, config, undefined, nowMs));
    const { categories, looks } = portfolioPresentation(await getJson(fetcher, config.portfolioUrl, config, undefined, nowMs));
    catalog = { as_of, categories, projects: projects.map((p) => ({ ...p, accent: looks[p.id]?.accent ?? null, logo: looks[p.id]?.logo ?? null })) };
  } catch (e) {
    catalogError = e.message;
  }
  if (catalog !== null) await store.writeCatalog(db, catalog);
  else catalog = await store.readCatalog(db); // keep tracking the last good list
  if (catalog === null) throw new Error(`no catalog yet: ${catalogError}`);

  const packages = trackedPackages(catalog.projects);
  const tasks = tasksFor(catalog.projects, packages, { authenticated: config.githubToken !== null });
  const due = plan(tasks, states, nowMs, config.budget);
  // A source that rate-limits one task gets no more requests this run; its
  // remaining tasks stay due and run in a later one.
  const waiting = waitingSources(states, nowMs);
  const outcomes = [];
  for (const t of due) {
    const kind = KINDS[t.kind];
    if (waiting.has(kind.source)) continue;
    let writes = [];
    let error = null;
    let notBefore = null;
    try {
      const { json, complete } = await fetchTask(fetcher, kind, t, nowMs, states.get(t.id)?.last_ok != null, config);
      writes = kind.writes(t.key, json, today, complete);
    } catch (e) {
      error = String(e.message).slice(0, 200);
      if (e instanceof HttpError && e.retryAtMs !== null) {
        notBefore = new Date(e.retryAtMs).toISOString();
        waiting.add(kind.source);
      }
    }
    await store.recordTask(db, { id: t.id, source: kind.source, nowIso, writes, error, notBefore });
    outcomes.push({ task: t.id, ok: error === null, error, not_before: notBefore });
  }

  // Only the tasks the catalog calls for now: one it no longer does (a
  // project that left, a kind with no credential) says nothing about today.
  const current = new Set(tasks.map((t) => t.id));
  const rows = await store.readForModel(db, nowMs);
  rows.tasks = rows.tasks.filter((r) => current.has(r.task));
  const model = buildModel({ catalog, packages, ...rows }, nowMs);
  const docs = await Promise.all(documentsFrom(model).map(async (d) => ({ ...d, etag: await etagOf(d.body) })));
  await store.writeDocuments(db, model.built_at, docs);
  return { catalogError, ran: outcomes, model, documents: docs.length };
}
