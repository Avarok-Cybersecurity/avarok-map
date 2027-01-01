// The API's response bodies, cut from the model. Pure apart from hashing.
import { addDays, zeroFill } from './aggregate.mjs';

export const SOURCE = 'https://github.com/Avarok-Cybersecurity/avarok-map';
// The days the city page charts: the last 90 complete days.
export const PAGE_DAYS = 90;

// A series as plain values over the page's days, or null when there is none.
const onPageDays = (series, from, to) => (series === null ? null : zeroFill(series.filter((p) => p.day >= from && p.day <= to), from, to).map((p) => p.value));

// Which sources answered, and when each last did. Per kind of task: how many
// there are, how many last failed, how many of those are waiting out a rate
// limit, and the oldest answer still shown for a failing one (null when a
// failing task never answered). Per task details stay in `failing`.
export function sourcesOf(tasks) {
  const by = new Map();
  for (const t of tasks) {
    const s = by.get(t.source) ?? { source: t.source, last_ok: null, failing: [], kinds: {} };
    const kind = t.task.split(':')[0];
    const k = s.kinds[kind] ?? { tasks: 0, failing: 0, rate_limited: 0, never_answered: 0, oldest_ok: null };
    k.tasks++;
    if (t.last_ok !== null && (s.last_ok === null || t.last_ok > s.last_ok)) s.last_ok = t.last_ok;
    if (t.last_error !== null) {
      s.failing.push({ task: t.task, error: t.last_error, last_ok: t.last_ok, not_before: t.not_before });
      k.failing++;
      if (t.not_before !== null) k.rate_limited++;
      if (t.last_ok === null) k.never_answered++;
      else if (k.oldest_ok === null || t.last_ok < k.oldest_ok) k.oldest_ok = t.last_ok;
    }
    s.kinds[kind] = k;
    by.set(t.source, s);
  }
  return [...by.values()].sort((a, b) => (a.source < b.source ? -1 : 1));
}

// Everything the city page draws, in one document.
function cityPage(model) {
  const to = model.end_day;
  const from = addDays(to, -(PAGE_DAYS - 1));
  const days = zeroFill([], from, to).map((p) => p.day);
  const count = (s) => model.projects.filter((p) => p.status === s).length;
  return {
    catalog_as_of: model.catalog_as_of,
    categories: model.categories,
    days,
    totals: { projects: model.projects.length, active: count('active'), launched: count('launched'), pending: count('pending') },
    city: model.city,
    sources: sourcesOf(model.tasks),
    projects: model.projects.map((p) => ({
      id: p.id, name: p.name, category: p.category, status: p.status, headline: p.headline, repo: p.repo, site: p.site, accent: p.accent, logo: p.logo,
      packages: p.packages.map((k) => ({
        registry: k.registry, name: k.name, version: k.version, url: k.url, total: k.total, gap: k.gap, created: k.created, versions: k.versions,
        recent: onPageDays(p.series.by_package.find((b) => b.registry === k.registry && b.name === k.name).downloads, from, to),
      })),
      stars: p.latest.stars?.value ?? null,
      starred: p.starred,
      repo_created: p.repo_created,
      dependents: p.dependents,
      releases: p.releases.map(({ tag, published }) => ({ tag, date: published })),
      replaces: p.replaces,
      dependencies: p.dependencies,
      latest: p.latest,
    })),
  };
}

// path -> body. Paths are the exact request paths.
export function documentsFrom(model) {
  const head = { model_version: model.model_version, built_at: model.built_at, end_day: model.end_day, source: SOURCE, not_available: model.not_available };
  const docs = [
    { path: '/api/city', body: { ...head, ...cityPage(model) } },
    {
      path: '/api/latest',
      body: {
        ...head,
        summary: model.city.summary,
        projects: model.projects.map(({ id, name, category, status, repo, site, packages, latest, sources }) => ({ id, name, category, status, repo, site, packages, latest, sources })),
      },
    },
    ...model.projects.map((p) => ({ path: `/api/projects/${p.id}/series`, body: { ...head, project: p } })),
  ];
  return docs.map((d) => ({ path: d.path, body: JSON.stringify(d.body) }));
}

export async function etagOf(body) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `"${hex.slice(0, 32)}"`;
}
