// Everything the API serves, computed once after each collection from the
// catalog and the rows in D1. Pure: the clock is a parameter.
import { addDays, cumulative, deltas, growth, latest, sumSeries, sumWindow, topMovers, zeroFill } from './aggregate.mjs';

export const MODEL_VERSION = 1;
export const HISTORY_DAYS = 400;

export const NOT_AVAILABLE = {
  npm_dependents: 'npm has no free official API for dependents; not collected',
  pypi_dependents: 'PyPI has no free official API for dependents; not collected',
};
export const REPOSITORY_GAP = 'a GitHub repository, not a registry package, so there are no download counts';
export const DOCKER_GAP = 'Docker Hub reports a running pull total only; daily pulls are the difference between two collections and appear after the second';

// A task as the API reports it. not_before is set while its source waits out a rate limit.
const taskView = (t) => ({ task: t.task, source: t.source, last_ok: t.last_ok, last_error: t.last_error === null ? null : t.last_error.slice(0, 200), not_before: t.not_before });
const REGISTRY_OF_KIND ={ crates: 'crates.io', npm: 'npm', pypi: 'pypi', docker: 'docker' };
const subjectOfTask = (task) => {
  const [kind, ...rest] = task.split(':');
  const key = rest.join(':');
  return kind.startsWith('github-') ? `github:${key}` : `${REGISTRY_OF_KIND[kind.split('-')[0]]}:${key}`;
};

// Daily downloads of one package over complete days, or null with the reason.
export function packageDownloads(registry, rows, endDay) {
  if (registry === 'docker') {
    const d = deltas(rows.pulls_total).filter((p) => p.day <= endDay);
    return d.length ? { series: zeroFill(d, d[0].day, endDay), gap: null } : { series: null, gap: DOCKER_GAP };
  }
  const complete = rows.downloads.filter((p) => p.day <= endDay);
  if (!complete.length) return { series: null, gap: null };
  return { series: zeroFill(complete, complete[0].day, endDay), gap: null };
}

export function buildModel({ catalog, packages, daily, releases, tasks, lists }, nowMs) {
  const builtAt = new Date(nowMs).toISOString();
  const endDay = addDays(builtAt.slice(0, 10), -1); // the last complete UTC day
  const bySubject = new Map();
  for (const r of daily) {
    const key = `${r.subject}\u0000${r.metric}`;
    if (!bySubject.has(key)) bySubject.set(key, []);
    bySubject.get(key).push({ day: r.day, value: r.value });
  }
  const series = (subject, metric) => (bySubject.get(`${subject}\u0000${metric}`) ?? []).slice().sort((a, b) => (a.day < b.day ? -1 : 1));
  const listOf = (subject, kind) => lists.get(`${subject}\u0000${kind}`) ?? null;
  const taskFor = new Map();
  for (const t of tasks) {
    const s = subjectOfTask(t.task);
    if (!taskFor.has(s)) taskFor.set(s, []);
    taskFor.get(s).push(taskView(t));
  }
  const failure = (subject) => (taskFor.get(subject) ?? []).find((t) => t.last_error !== null && t.last_ok === null)?.last_error ?? null;

  const describe = (k) => {
    const subject = `${k.registry}:${k.name}`;
    const { series: downloads, gap } = packageDownloads(k.registry, { downloads: series(subject, 'downloads'), pulls_total: series(subject, 'pulls_total') }, endDay);
    const reported = latest(series(subject, k.registry === 'docker' ? 'pulls_total' : 'downloads_total'));
    const meta = listOf(subject, 'versions');
    const why = gap ?? (downloads === null ? (failure(subject) ? `not available yet (${failure(subject)})` : 'not collected yet') : null);
    return {
      registry: k.registry, name: k.name, downloads, gap: why,
      reported_total: reported,
      total: reported?.value ?? (downloads === null ? null : downloads.reduce((s, p) => s + p.value, 0)),
      created: meta?.created ?? null,
      versions: meta?.versions ?? [],
      dependents: k.registry === 'crates.io' ? listOf(subject, 'dependents') : null,
      reverse_dependencies: k.registry === 'crates.io' ? series(subject, 'reverse_dependencies') : [],
      sources: taskFor.get(subject) ?? [],
    };
  };
  const packageInfo = new Map(packages.map((k) => [`${k.registry}:${k.name}`, describe(k)]));
  const registryParts = new Map();

  const projects = catalog.projects.map((p) => {
    const own = p.packages.map((k) => ({ ...packageInfo.get(`${k.registry}:${k.name}`), version: k.version, url: k.url }));
    for (const k of own) if (k.downloads) {
      if (!registryParts.has(k.registry)) registryParts.set(k.registry, []);
      registryParts.get(k.registry).push(k.downloads);
    }
    const downloads = sumSeries(own.map((k) => k.downloads ?? []));
    const crates = own.filter((k) => k.registry === 'crates.io');
    const revdeps = crates.length ? sumSeries(crates.map((k) => k.reverse_dependencies)) : [];
    const gh = p.repo ? `github:${p.repo}` : null;
    const starSnapshots = gh ? series(gh, 'stars') : [];
    const starred = gh ? listOf(gh, 'starred') : null;
    const repoFacts = gh ? listOf(gh, 'repo') : null;
    const projectReleases = p.repo ? releases.filter((r) => r.repo === p.repo).map(({ tag, published, url }) => ({ tag, published, url })).sort((a, b) => (a.published < b.published ? 1 : -1)) : [];
    const replaces = p.replaces.map((r) => {
      const info = packageInfo.get(`${r.registry}:${r.package}`);
      const d = info?.downloads ?? null;
      return { ...r, downloads_30d: d === null ? null : sumWindow(d, endDay, 30), total: info?.reported_total?.value ?? null, gap: r.registry === 'github' ? REPOSITORY_GAP : info === undefined ? 'not collected yet' : info.gap };
    });
    return {
      id: p.id, name: p.name, category: p.category, status: p.status, headline: p.headline, repo: p.repo, site: p.site, accent: p.accent, logo: p.logo,
      packages: own.map(({ registry, name, version, url, reported_total, total, gap, created, versions }) => ({ registry, name, version, url, reported_total, total, gap, created, versions })),
      latest: {
        downloads_7d: sumWindow(downloads, endDay, 7),
        downloads_30d: sumWindow(downloads, endDay, 30),
        week_over_week: growth(downloads, endDay, 7),
        growth_30d: growth(downloads, endDay, 30),
        stars: latest(starSnapshots),
        reverse_dependencies: crates.length ? latest(revdeps) : null,
        latest_release: projectReleases[0] ?? null,
      },
      series: {
        downloads,
        downloads_cumulative: cumulative(downloads),
        by_package: own.map(({ registry, name, downloads: d }) => ({ registry, name, downloads: d })),
        stars: starSnapshots,
        reverse_dependencies: revdeps,
      },
      starred: starred?.complete ? starred.days : null,
      repo_created: repoFacts?.created ?? null,
      dependents: crates.length ? crates.flatMap((k) => k.dependents ?? []).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.name < b.name ? -1 : 1)) : null,
      replaces,
      dependencies: p.dependencies ?? null,
      releases: projectReleases,
      sources: [...own.flatMap((k) => k.sources), ...(gh ? taskFor.get(gh) ?? [] : [])],
    };
  });

  const cityDownloads = sumSeries(projects.map((p) => p.series.downloads));
  const byRegistry = [...registryParts.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([registry, parts]) => {
    const s = sumSeries(parts);
    return { registry, downloads_7d: sumWindow(s, endDay, 7), downloads_30d: sumWindow(s, endDay, 30), downloads: s };
  });
  const recentStart = addDays(endDay, -29);
  return {
    model_version: MODEL_VERSION,
    built_at: builtAt,
    end_day: endDay,
    catalog_as_of: catalog.as_of,
    categories: catalog.categories,
    not_available: NOT_AVAILABLE,
    city: {
      summary: {
        projects: projects.length,
        packages: packages.filter((k) => k.role === 'own').length,
        downloads_7d: sumWindow(cityDownloads, endDay, 7),
        downloads_30d: sumWindow(cityDownloads, endDay, 30),
        week_over_week: growth(cityDownloads, endDay, 7),
        growth_30d: growth(cityDownloads, endDay, 30),
        stars: projects.reduce((s, p) => s + (p.latest.stars?.value ?? 0), 0),
        reverse_dependencies: projects.reduce((s, p) => s + (p.latest.reverse_dependencies?.value ?? 0), 0),
        releases_30d: projects.reduce((s, p) => s + p.releases.filter((r) => r.published >= recentStart && r.published <= endDay).length, 0),
      },
      downloads: cityDownloads,
      downloads_cumulative: cumulative(cityDownloads),
      by_registry: byRegistry,
      stars: sumSeries(projects.map((p) => p.series.stars)),
      reverse_dependencies: sumSeries(projects.map((p) => p.series.reverse_dependencies)),
      top_movers: topMovers(projects.map((p) => ({ id: p.id, series: p.series.downloads })), endDay, 5),
      releases: projects.flatMap((p) => p.releases.map((r) => ({ project: p.id, ...r }))).sort((a, b) => (a.published < b.published ? 1 : a.published > b.published ? -1 : a.project < b.project ? -1 : 1)),
    },
    projects,
    tasks: tasks.map(taskView),
  };
}
