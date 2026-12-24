// Collection tasks: what to fetch for each tracked project and package, how
// often, and what the answer becomes. Pure: no I/O, no clock of its own.
import * as parse from './parse.mjs';

const HOUR = 3600_000;
export const DAY_MS = 24 * HOUR;
export const PAGE_SIZE = 100;

export function utcDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

const enc = encodeURIComponent;
const pathOf = (n) => n.split('/').map(enc).join('/');
const dockerRepo = (n) => pathOf(n.includes('/') ? n : `library/${n}`);
const snapshot = (subject, metric, today, value) => ({ type: 'daily', subject, metric, rows: [{ day: today, value }] });
const list = (subject, kind, body) => ({ type: 'list', subject, kind, body });

// Each kind: cadence, source label, URL, and the writes its parsed answer
// makes (at most MAX_WRITES). `pages` > 1 means the collector follows pages
// of PAGE_SIZE until a short page, and passes the concatenated list.
export const MAX_WRITES = 2;
export const KINDS = {
  'github-repo': {
    cadence: 6 * HOUR, source: 'GitHub API', pages: 1,
    url: (repo) => `https://api.github.com/repos/${repo}`,
    writes: (repo, json, today) => {
      const f = parse.githubRepoFacts(json);
      return [snapshot(`github:${repo}`, 'stars', today, f.stars), list(`github:${repo}`, 'repo', f)];
    },
  },
  'github-releases': {
    cadence: 24 * HOUR, source: 'GitHub API', pages: 1,
    url: (repo) => `https://api.github.com/repos/${repo}/releases?per_page=${PAGE_SIZE}`,
    writes: (repo, json) => [{ type: 'releases', repo, rows: parse.githubReleases(json) }],
  },
  'github-stargazers': {
    // The first 1,000 stars. GitHub answers this list only to an authenticated request.
    cadence: 24 * HOUR, source: 'GitHub API', pages: 10, authenticated: true,
    url: (repo, nowMs, seeded, page) => `https://api.github.com/repos/${repo}/stargazers?per_page=${PAGE_SIZE}&page=${page}`,
    accept: 'application/vnd.github.star+json',
    writes: (repo, json, today, complete) => [list(`github:${repo}`, 'starred', { days: parse.githubStarDays(json), complete })],
  },
  'crates-daily': {
    cadence: 24 * HOUR, source: 'crates.io', pages: 1,
    url: (name) => `https://crates.io/api/v1/crates/${enc(name)}/downloads`,
    writes: (name, json) => [{ type: 'daily', subject: `crates.io:${name}`, metric: 'downloads', rows: parse.cratesDaily(json) }],
  },
  'crates-meta': {
    cadence: 6 * HOUR, source: 'crates.io', pages: 1,
    url: (name) => `https://crates.io/api/v1/crates/${enc(name)}`,
    writes: (name, json, today) => {
      const m = parse.cratesMeta(json);
      return [snapshot(`crates.io:${name}`, 'downloads_total', today, m.total), list(`crates.io:${name}`, 'versions', { created: m.created, versions: m.versions })];
    },
  },
  'crates-dependents': {
    cadence: 24 * HOUR, source: 'crates.io', pages: 1,
    url: (name) => `https://crates.io/api/v1/crates/${enc(name)}/reverse_dependencies?per_page=${PAGE_SIZE}`,
    writes: (name, json, today) => {
      const d = parse.cratesDependents(json);
      return [snapshot(`crates.io:${name}`, 'reverse_dependencies', today, d.total), list(`crates.io:${name}`, 'dependents', d.dependents)];
    },
  },
  'npm-range': {
    cadence: 24 * HOUR, source: 'npm', pages: 1,
    // The first run seeds a year (npm keeps 18 months); later runs fetch the last 30 days again.
    url: (name, nowMs, seeded) => `https://api.npmjs.org/downloads/range/${utcDay(nowMs - (seeded ? 30 : 365) * DAY_MS)}:${utcDay(nowMs - DAY_MS)}/${pathOf(name)}`,
    writes: (name, json) => [{ type: 'daily', subject: `npm:${name}`, metric: 'downloads', rows: parse.npmRange(json) }],
  },
  'npm-meta': {
    cadence: 24 * HOUR, source: 'npm', pages: 1,
    url: (name) => `https://registry.npmjs.org/${name.startsWith('@') ? `@${enc(name.slice(1))}` : enc(name)}`,
    writes: (name, json) => [list(`npm:${name}`, 'versions', { created: null, versions: parse.npmVersions(json) })],
  },
  'pypi-overall': {
    cadence: 24 * HOUR, source: 'pypistats.org', pages: 1,
    url: (name) => `https://pypistats.org/api/packages/${enc(name.toLowerCase())}/overall?mirrors=false`,
    writes: (name, json) => [{ type: 'daily', subject: `pypi:${name}`, metric: 'downloads', rows: parse.pypiOverall(json) }],
  },
  'pypi-meta': {
    cadence: 24 * HOUR, source: 'PyPI', pages: 1,
    url: (name) => `https://pypi.org/pypi/${enc(name)}/json`,
    writes: (name, json) => [list(`pypi:${name}`, 'versions', { created: null, versions: parse.pypiVersions(json) })],
  },
  'docker-pulls': {
    cadence: 6 * HOUR, source: 'Docker Hub', pages: 1,
    url: (name) => `https://hub.docker.com/v2/repositories/${dockerRepo(name)}/`,
    writes: (name, json, today) => [snapshot(`docker:${name}`, 'pulls_total', today, parse.dockerPulls(json))],
  },
  'docker-tags': {
    cadence: 24 * HOUR, source: 'Docker Hub', pages: 1,
    url: (name) => `https://hub.docker.com/v2/repositories/${dockerRepo(name)}/tags?page_size=25&ordering=last_updated`,
    writes: (name, json) => [list(`docker:${name}`, 'versions', { created: null, versions: parse.dockerTags(json) })],
  },
};

const PACKAGE_KINDS = {
  own: { 'crates.io': ['crates-daily', 'crates-meta', 'crates-dependents'], npm: ['npm-range', 'npm-meta'], pypi: ['pypi-overall', 'pypi-meta'], docker: ['docker-pulls', 'docker-tags'] },
  replaces: { 'crates.io': ['crates-daily', 'crates-meta'], npm: ['npm-range'], pypi: ['pypi-overall'], docker: ['docker-pulls'] },
};

// Every package to track: each project's own, then those it replaces.
export function trackedPackages(projects) {
  const seen = new Map();
  for (const p of projects) {
    for (const k of p.packages) seen.set(`${k.registry}:${k.name}`, { registry: k.registry, name: k.name, project_id: p.id, role: 'own' });
  }
  for (const p of projects) {
    for (const r of p.replaces) {
      if (r.registry === 'github') continue; // a repository, not a package: no counts to collect
      const key = `${r.registry}:${r.package}`;
      if (!seen.has(key)) seen.set(key, { registry: r.registry, name: r.package, project_id: p.id, role: 'replaces' });
    }
  }
  return [...seen.values()];
}

// Every task the tracked projects call for, in a stable order. A project in
// development has no public repository statistics yet; what it replaces is
// still tracked. A kind that needs an authenticated request is left out when
// the collector has no credential, rather than failing on every run.
export function tasksFor(projects, packages, { authenticated }) {
  if (typeof authenticated !== 'boolean') throw new Error('tasksFor: authenticated must be a boolean');
  const repoKinds = ['github-repo', 'github-releases', 'github-stargazers'].filter((k) => authenticated || !KINDS[k].authenticated);
  const out = [];
  for (const p of projects) {
    if (p.repo && p.status !== 'pending') out.push(...repoKinds.map((kind) => ({ id: `${kind}:${p.repo}`, kind, key: p.repo })));
  }
  for (const k of packages) out.push(...PACKAGE_KINDS[k.role][k.registry].map((kind) => ({ id: `${kind}:${k.name}`, kind, key: k.name })));
  return out;
}

// How long to wait when a rate-limited source names no time, and the bounds
// on any wait it does name.
const WAIT_WITHOUT_HINT_MS = HOUR;
const MIN_WAIT_MS = 60_000;
const MAX_WAIT_MS = 24 * HOUR;

// When a refused request may be tried again, or null when the refusal is not
// a rate limit. 429 always is; a 403 is when it says so (no requests left, or
// a Retry-After). Retry-After wins over X-RateLimit-Reset. `header` reads a
// response header by name, null when absent.
export function retryAt(status, header, nowMs) {
  const retryAfter = header('retry-after')?.trim() ?? null;
  const reset = header('x-ratelimit-reset')?.trim() ?? null;
  const limited = status === 429 || (status === 403 && (retryAfter !== null || header('x-ratelimit-remaining') === '0'));
  if (!limited) return null;
  let at = nowMs + WAIT_WITHOUT_HINT_MS;
  if (retryAfter !== null && /^\d+$/.test(retryAfter)) at = nowMs + Number(retryAfter) * 1000;
  else if (retryAfter !== null && !Number.isNaN(Date.parse(retryAfter))) at = Date.parse(retryAfter);
  else if (reset !== null && /^\d+$/.test(reset)) at = Number(reset) * 1000;
  return Math.min(Math.max(at, nowMs + MIN_WAIT_MS), nowMs + MAX_WAIT_MS);
}

// Sources waiting out a rate limit at `nowMs`.
export function waitingSources(states, nowMs) {
  const out = new Set();
  for (const s of states.values()) if (s.not_before != null && Date.parse(s.not_before) > nowMs) out.add(s.source);
  return out;
}

// The tasks to run now: those whose cadence has passed since their last
// attempt (never-run first, then the longest-waiting), within the budgets:
// `subrequests` (a task costs one per page it may fetch), `tasks`, and
// `perSource`, which spreads one source's tasks across runs. A source waiting
// out a rate limit gets none.
export function plan(tasks, states, nowMs, { subrequests, tasks: maxTasks, perSource }) {
  for (const [k, v] of [['subrequests', subrequests], ['tasks', maxTasks], ['perSource', perSource]]) {
    if (!Number.isInteger(v) || v < 0) throw new Error(`plan: ${k} must be a non-negative integer`);
  }
  const waiting = waitingSources(states, nowMs);
  const lastAttempt = (t) => states.get(t.id)?.last_attempt ?? null;
  const due = tasks
    .filter((t) => !waiting.has(KINDS[t.kind].source))
    .filter((t) => {
      // A rate-limited task is due again as soon as its wait is over.
      if (states.get(t.id)?.not_before != null) return true;
      const last = lastAttempt(t);
      return last === null || nowMs - Date.parse(last) >= KINDS[t.kind].cadence;
    })
    .sort((a, b) => {
      const la = lastAttempt(a) ?? '';
      const lb = lastAttempt(b) ?? '';
      if (la !== lb) return la < lb ? -1 : 1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  const out = [];
  const bySource = new Map();
  let spent = 0;
  for (const t of due) {
    if (out.length === maxTasks) break;
    const { pages: cost, source } = KINDS[t.kind];
    if (spent + cost > subrequests || (bySource.get(source) ?? 0) === perSource) continue;
    out.push(t);
    bySource.set(source, (bySource.get(source) ?? 0) + 1);
    spent += cost;
  }
  return out;
}
