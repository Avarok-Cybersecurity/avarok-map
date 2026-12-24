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
  }));
  const replaces = doc.projects.flatMap((p) => p.replaces.map((r) => ({
    project: p.id,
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

// How long ago an ISO time was, for "collected 5 min ago".
export function ageOf(iso, nowMs) {
  const min = Math.round((nowMs - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return `${Math.round(min / 1440)} days ago`;
}
