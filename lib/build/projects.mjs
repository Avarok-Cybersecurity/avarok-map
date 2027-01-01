// data/projects.json: the public subset of portfolio.json that other sites
// serve (e.g. avarok.net/projects.json). Derived only from portfolio.json.
export const PUBLIC_SCHEMA_VERSION = 1;
export const PUBLIC_SOURCE = 'https://github.com/Avarok-Cybersecurity/avarok-map';

export function publicProjection(portfolio) {
  return {
    schema_version: PUBLIC_SCHEMA_VERSION,
    as_of: portfolio.as_of,
    title: portfolio.title,
    live_stats: portfolio.live_stats,
    source: PUBLIC_SOURCE,
    projects: portfolio.projects.map((p) => ({
      id: p.id,
      name: p.name,
      tagline: p.tagline,
      category: p.category,
      headline: p.headline,
      description: p.description,
      site: p.site,
      repo: p.repo,
      packages: p.packages.map((k) => ({ registry: k.registry, name: k.name, url: k.url, version: k.version })),
      replaces: p.replaces,
      dependencies: p.dependencies,
      status: p.status,
      latest_release: p.latest_release,
    })),
  };
}
