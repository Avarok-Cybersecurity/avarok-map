// data/sites/<id>.json: each project's GeoHarness site input, mirrored into the
// project repo as .avarok/site.json by `build-city --sync-repos`, which adds
// `generated_from` (the avarok-map commit; a file cannot contain its own).
// Derived only from portfolio.json.
export const GENERATED_NOTICE = 'Generated from city.yaml in https://github.com/Avarok-Cybersecurity/avarok-map. Do not edit; open a pull request there.';
const SHIPPED = new Set(['launched', 'active']);

// Every other shipped project, in city order: the more-software list.
export function network(portfolio, selfId) {
  return portfolio.projects
    .filter((p) => p.id !== selfId && SHIPPED.has(p.status) && (p.site ?? p.repo) !== null)
    .map((p) => ({ id: p.id, name: p.name, tagline: p.tagline, headline: p.headline, site: p.site ?? p.repo }));
}

export function siteInput(portfolio, p) {
  const category = portfolio.categories.find((c) => c.id === p.category);
  return {
    generated: GENERATED_NOTICE,
    identity: { id: p.id, name: p.name, repo: p.repo, site: p.site_target, category: { id: category.id, title: category.title } },
    site_design: p.site_design,
    replaces: p.replaces,
    dependencies: p.dependencies,
    packages: p.packages.map((k) => ({ registry: k.registry, name: k.name, url: k.url, version: k.version })),
    network: network(portfolio, p.id),
  };
}

export function siteFiles(portfolio) {
  return portfolio.projects.map((p) => ({ id: p.id, repo: p.repo, doc: siteInput(portfolio, p) }));
}
