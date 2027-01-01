// city.yaml + data/collected.json + data/dependencies.json -> data/portfolio.json's shape. Pure.
import { dependenciesOf, withSupplyChainReason } from './dependencies.mjs';
import { computeAsOf, deriveStatus, resolveStatus } from './status.mjs';

export const SCHEMA_VERSION = 2;

export function compareProjects(categoryOrder) {
  return (a, b) => {
    const c = categoryOrder.get(a.category) - categoryOrder.get(b.category);
    if (c !== 0) return c;
    if (a.order !== b.order) return a.order - b.order;
    const an = a.name.toLowerCase();
    const bn = b.name.toLowerCase();
    return an < bn ? -1 : an > bn ? 1 : 0;
  };
}

export function buildPortfolio(city, collected, measured) {
  const facts = (p) => {
    const f = collected.projects[p.id];
    if (!f) throw new Error(`${p.id}: not in data/collected.json; run npm run collect`);
    return f;
  };
  const asOf = computeAsOf(city.projects.map((p) => facts(p).last_commit?.date ?? null));
  const windowDays = city.config.activeWindowDays;
  const categoryOrder = new Map(city.categories.map((c) => [c.id, c.order]));

  const projects = city.projects.map((p) => {
    const f = facts(p);
    const derived = deriveStatus({ ...f.evidence, lastCommitDate: f.last_commit?.date ?? null, asOf, windowDays });
    const status = resolveStatus({ override: p.status, derived });
    const dependencies = dependenciesOf(p, f.packages, measured);
    return {
      id: p.id,
      name: p.name,
      tagline: p.tagline,
      category: p.category,
      order: p.order,
      repo: f.repo,
      site: f.evidence.deployed ? f.site : null,
      site_target: f.site,
      headline: p.headline.text,
      headline_source: p.headline.source,
      description: f.description,
      topics: f.topics,
      replaces: withSupplyChainReason(p.replaces, dependencies),
      dependencies,
      site_design: p.site_design,
      latest_release: f.latest_release,
      last_commit: f.last_commit,
      packages: f.packages,
      logo: f.logo,
      accent: f.accent,
      evidence: f.evidence,
      status: status.status,
      status_source: status.source,
      status_reason: status.reason,
    };
  });
  projects.sort(compareProjects(categoryOrder));

  const generatedFrom = {}; // key order comes from canonicalJson
  for (const p of projects) {
    if (p.repo && p.last_commit) generatedFrom[p.repo.replace('https://github.com/', '')] = p.last_commit.sha;
  }
  const count = (pred) => projects.filter(pred).length;
  return {
    schema_version: SCHEMA_VERSION,
    title: city.title,
    subtitle: city.subtitle,
    publisher: city.publisher,
    // Like a project site, the live-stats link is published only once it answers.
    live_stats: collected.live_stats_up ? city.liveStats : null,
    author: collected.author,
    as_of: asOf,
    config: { active_window_days: windowDays },
    generated_from: generatedFrom,
    totals: {
      projects: projects.length,
      launched: count((p) => p.status === 'launched'),
      active: count((p) => p.status === 'active'),
      pending: count((p) => p.status === 'pending'),
    },
    categories: city.categories.map((c) => ({ id: c.id, title: c.title, subtitle: c.subtitle, count: count((p) => p.category === c.id) })),
    projects,
  };
}
