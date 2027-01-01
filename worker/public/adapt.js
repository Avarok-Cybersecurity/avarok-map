// The /api/city document in the shape the page draws from. Pure: no DOM,
// no fetch, so it is tested against documents built from recorded answers.

export function adapt(doc) {
  if (doc?.model_version !== 1 || !Array.isArray(doc.days) || !Array.isArray(doc.projects)) throw new Error('unexpected /api/city document');
  const projects = doc.projects.map((p) => ({
    id: p.id,
    name: p.name,
    cat: p.category,
    status: p.status,
    headline: p.headline,
    site: p.site,
    repo: p.repo === null ? null : `https://github.com/${p.repo}`,
    logo: p.logo,
    packages: p.packages.map((k) => ({
      reg: k.registry, name: k.name, version: k.version, url: k.url, total: k.total, daily: k.recent, gap: k.gap, created: k.created, versions: k.versions,
    })),
    stars: p.stars,
    starred: p.starred,
    releases: p.releases,
    dependents: p.dependents,
    dependencies: p.dependencies ?? null,
  }));
  const replaces = doc.projects.flatMap((p) => p.replaces.map((r, i) => ({
    project: p.id,
    dependencies: (p.dependencies ? [p.dependencies.target, ...p.dependencies.other_targets] : [])[i] ?? null,
    name: r.name,
    registry: r.registry,
    license: r.license,
    ref: r.reference_version,
    url: r.url,
    bench: r.benchmark,
    reasons: r.reasons,
    d30: r.downloads_30d,
    total: r.total,
  })));
  return {
    taken: doc.built_at,
    end_day: doc.end_day,
    portfolio_as_of: doc.catalog_as_of,
    days: doc.days,
    categories: doc.categories,
    totals: doc.totals,
    projects,
    replaces,
    sources: doc.sources,
    not_available: doc.not_available,
  };
}

// One short sentence on a kind of task that is not all answered, from the
// per-kind summary in /api/city's sources; '' when every task answered. The
// tasks and their errors stay in the API. `what` names the value ("Stars"),
// `noun` the things counted ("repositories"), `limiter` the source.
export function sourceStatus(k, { what, noun, limiter }, nowMs) {
  if (!k || k.failing === 0) return '';
  const parts = [];
  if (k.rate_limited) parts.push(`${what} for ${k.rate_limited} of ${k.tasks} ${noun} ${k.rate_limited === 1 ? 'is' : 'are'} being refreshed (${limiter} rate limit)`);
  const other = k.failing - k.rate_limited;
  if (other) parts.push(`${other} of ${k.tasks} ${noun} ${other === 1 ? 'has' : 'have'} no answer yet`);
  const shown = k.oldest_ok === null ? 'shown as — until the first answer'
    : k.never_answered ? `showing values from ${ageOf(k.oldest_ok, nowMs)}, or — where none has arrived`
    : `showing values from ${ageOf(k.oldest_ok, nowMs)}`;
  return `${parts.join(', and ')}; ${shown}.`;
}

// How long ago an ISO time was, for "collected 5 min ago".
export function ageOf(iso, nowMs) {
  const min = Math.round((nowMs - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return `${Math.round(min / 1440)} days ago`;
}
