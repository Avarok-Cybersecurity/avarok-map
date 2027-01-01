// Pure parsers: one registry answer in, plain values out. Each throws on a
// shape it does not recognise, so a changed API shows up as a task error
// instead of as zeros.

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function fail(what, why) {
  throw new Error(`${what}: ${why}`);
}

function count(x, what) {
  if (!Number.isSafeInteger(x) || x < 0) fail(what, `expected a non-negative integer, got ${JSON.stringify(x)}`);
  return x;
}

function day(x, what) {
  if (typeof x !== 'string' || !DAY.test(x)) fail(what, `expected YYYY-MM-DD, got ${JSON.stringify(x)}`);
  return x;
}

function sortedDays(map) {
  return [...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, value]) => ({ day: d, value }));
}

// crates.io /api/v1/crates/<name>/downloads: per-version daily counts for the
// last 90 days, plus downloads of versions outside the top ten.
export function cratesDaily(json) {
  const sum = new Map();
  const add = (rows, what) => {
    if (!Array.isArray(rows)) fail('crates.io downloads', `${what} is not a list`);
    for (const r of rows) {
      const d = day(r.date, 'crates.io downloads');
      sum.set(d, (sum.get(d) ?? 0) + count(r.downloads, 'crates.io downloads'));
    }
  };
  add(json?.version_downloads, 'version_downloads');
  add(json?.meta?.extra_downloads, 'meta.extra_downloads');
  return sortedDays(sum);
}

// crates.io /api/v1/crates/<name>: all-time downloads.
export function cratesTotal(json) {
  return count(json?.crate?.downloads, 'crates.io crate.downloads');
}

// crates.io /api/v1/crates/<name>/reverse_dependencies: meta.total.
export function cratesReverseDependencies(json) {
  return count(json?.meta?.total, 'crates.io reverse_dependencies meta.total');
}

// api.npmjs.org /downloads/range/<start>:<end>/<package>
export function npmRange(json) {
  if (!Array.isArray(json?.downloads)) fail('npm range', 'downloads is not a list');
  const m = new Map();
  for (const r of json.downloads) m.set(day(r.day, 'npm range'), count(r.downloads, 'npm range'));
  return sortedDays(m);
}

// pypistats.org /api/packages/<name>/overall?mirrors=false: about 180 days.
export function pypiOverall(json) {
  if (!Array.isArray(json?.data)) fail('pypistats overall', 'data is not a list');
  const m = new Map();
  for (const r of json.data) {
    if (r.category !== 'without_mirrors') continue;
    m.set(day(r.date, 'pypistats overall'), count(r.downloads, 'pypistats overall'));
  }
  return sortedDays(m);
}

// hub.docker.com /v2/repositories/<namespace>/<name>/: all-time pulls.
export function dockerPulls(json) {
  return count(json?.pull_count, 'Docker Hub pull_count');
}

// api.github.com /repos/<owner>/<repo>
export function githubStars(json) {
  return count(json?.stargazers_count, 'GitHub stargazers_count');
}

// api.github.com /repos/<owner>/<repo>/releases: published, non-draft releases.
export function githubReleases(json) {
  if (!Array.isArray(json)) fail('GitHub releases', 'not a list');
  return json
    .filter((r) => r.draft === false && typeof r.published_at === 'string')
    .map((r) => {
      if (typeof r.tag_name !== 'string' || r.tag_name === '') fail('GitHub releases', 'tag_name missing');
      if (typeof r.html_url !== 'string' || !r.html_url.startsWith('https://github.com/')) fail('GitHub releases', 'html_url missing');
      return { tag: r.tag_name, published: day(r.published_at.slice(0, 10), 'GitHub releases'), url: r.html_url };
    });
}

// crates.io /api/v1/crates/<name>: all-time downloads, first publish and versions.
export function cratesMeta(json) {
  if (!Array.isArray(json?.versions)) fail('crates.io crate', 'versions is not a list');
  return {
    total: cratesTotal(json),
    created: day(String(json.crate.created_at).slice(0, 10), 'crates.io crate.created_at'),
    versions: json.versions.filter((v) => v.yanked !== true).map((v) => ({ tag: String(v.num), date: day(String(v.created_at).slice(0, 10), 'crates.io version') })),
  };
}

// crates.io reverse_dependencies?per_page=100: the crates that depend on this one.
export function cratesDependents(json) {
  if (!Array.isArray(json?.versions)) fail('crates.io reverse_dependencies', 'versions is not a list');
  return {
    total: cratesReverseDependencies(json),
    dependents: json.versions.map((v) => ({ name: String(v.crate), version: String(v.num), date: day(String(v.created_at).slice(0, 10), 'crates.io dependent') })),
  };
}

// registry.npmjs.org/<package>: version publish times.
export function npmVersions(json) {
  if (typeof json?.time !== 'object' || json.time === null) fail('npm metadata', 'time is missing');
  return Object.entries(json.time)
    .filter(([k]) => k !== 'created' && k !== 'modified' && !k.includes('stage'))
    .map(([tag, t]) => ({ tag, date: day(String(t).slice(0, 10), 'npm time') }));
}

// pypi.org/pypi/<name>/json: each release's first upload.
export function pypiVersions(json) {
  if (typeof json?.releases !== 'object' || json.releases === null) fail('PyPI metadata', 'releases is missing');
  return Object.entries(json.releases)
    .filter(([, files]) => Array.isArray(files) && files.length > 0)
    .map(([tag, files]) => ({ tag, date: day(files.map((f) => String(f.upload_time)).sort()[0].slice(0, 10), 'PyPI upload_time') }));
}

// hub.docker.com tags: name and last push, without the moving "latest".
export function dockerTags(json) {
  if (!Array.isArray(json?.results)) fail('Docker Hub tags', 'results is not a list');
  return json.results.filter((t) => t.name !== 'latest').map((t) => ({ tag: String(t.name), date: day(String(t.last_updated).slice(0, 10), 'Docker Hub tag') }));
}

// api.github.com /repos/<owner>/<repo>
export function githubRepoFacts(json) {
  return { stars: githubStars(json), created: day(String(json.created_at).slice(0, 10), 'GitHub created_at') };
}

// api.github.com stargazers (application/vnd.github.star+json): the day of each star.
export function githubStarDays(json) {
  if (!Array.isArray(json)) fail('GitHub stargazers', 'not a list');
  return json.map((s) => day(String(s.starred_at).slice(0, 10), 'GitHub starred_at')).sort();
}

const REGISTRIES = new Set(['crates.io', 'npm', 'pypi', 'docker']);
const STATUSES = new Set(['launched', 'active', 'pending']);
const ID = /^[a-z0-9][a-z0-9-]*$/;
const PACKAGE = /^[@a-zA-Z0-9][\w./@-]*$/;

// avarok-map's data/projects.json: what to track and how to describe it.
// Nothing outside this file is ever tracked or shown.
export function projectsFile(json) {
  if (json?.schema_version !== 1) fail('projects.json', `unsupported schema_version ${JSON.stringify(json?.schema_version)}`);
  if (!Array.isArray(json.projects) || json.projects.length === 0) fail('projects.json', 'projects is empty');
  const seen = new Set();
  const projects = json.projects.map((p, position) => {
    if (typeof p.id !== 'string' || !ID.test(p.id)) fail('projects.json', `bad id ${JSON.stringify(p.id)}`);
    if (seen.has(p.id)) fail('projects.json', `duplicate id ${p.id}`);
    seen.add(p.id);
    if (!STATUSES.has(p.status)) fail('projects.json', `${p.id}: bad status`);
    const repo = p.repo === null ? null : githubRepo(p.repo, p.id);
    const packages = (p.packages ?? []).map((k) => {
      if (!REGISTRIES.has(k.registry)) fail('projects.json', `${p.id}: unknown registry ${k.registry}`);
      if (typeof k.name !== 'string' || !PACKAGE.test(k.name)) fail('projects.json', `${p.id}: bad package name`);
      return { registry: k.registry, name: k.name, version: k.version ?? null, url: k.url ?? null };
    });
    const replaces = (p.replaces ?? []).map((r) => {
      const m = /^(crates\.io|npm|pypi|docker|github):(\S+)$/.exec(r.registry ?? '');
      const ok = m && (m[1] === 'github' ? /^[A-Za-z0-9][\w-]*\/[A-Za-z0-9_][\w.-]*$/.test(m[2]) : PACKAGE.test(m[2]));
      if (!ok) fail('projects.json', `${p.id}: bad replaces registry`);
      return {
        name: String(r.name), registry: m[1], package: m[2], license: String(r.license), reference_version: String(r.reference_version), url: String(r.url),
        benchmark: r.benchmark?.headline ?? null,
        reasons: (r.reasons_obsoleted ?? []).map((x) => ({ kind: String(x.kind), text: String(x.text) })),
      };
    });
    return {
      id: p.id, name: String(p.name), category: String(p.category), status: p.status, headline: p.headline ?? null,
      repo, site: p.site ?? null, position, packages, replaces, dependencies: dependencyCounts(p.dependencies ?? null, p.id),
    };
  });
  return { as_of: day(json.as_of, 'projects.json as_of'), projects };
}

// The measured dependency counts, or null for a project without any (and for
// data from before they were measured). A null number stays null: not known.
function dependencyCounts(d, id) {
  if (d === null) return null;
  const whole = (v, what) => {
    if (v !== null && !(Number.isInteger(v) && v >= 0)) fail('projects.json', `${id}: bad dependency count ${what}`);
    return v;
  };
  const count = (c, what) => ({ name: String(c?.name), version: String(c?.version), total: whole(c?.total, what), installed: whole(c?.installed, what), compiled_in: whole(c?.compiled_in, what) });
  return {
    ours: count(d.ours, 'ours'), target: d.target === null ? null : count(d.target, 'target'), other_targets: (d.other_targets ?? []).map((c) => count(c, 'other_targets')),
    platform: String(d.platform), measured_at: day(d.measured_at, `projects.json ${id} measured_at`), summary: String(d.summary),
  };
}

// avarok-map's data/portfolio.json, read only for presentation: category
// titles, and each listed project's accent colour and logo.
export function portfolioPresentation(json) {
  if (!Array.isArray(json?.categories) || !Array.isArray(json?.projects)) fail('portfolio.json', 'categories or projects missing');
  const categories = json.categories.map((c) => ({ id: String(c.id), title: String(c.title), subtitle: String(c.subtitle) }));
  const looks = {};
  for (const p of json.projects) {
    const accent = /^#[0-9a-fA-F]{6}$/.test(p.accent ?? '') ? p.accent : null;
    const svg = typeof p.logo?.svg === 'string' && p.logo.svg.length <= 16000 && p.logo.svg.startsWith('<svg') ? p.logo.svg : null;
    looks[p.id] = { accent, logo: svg };
  }
  return { categories, looks };
}

function githubRepo(url, id) {
  const m = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/.exec(url);
  if (!m) fail('projects.json', `${id}: repo is not a GitHub URL`);
  return m[1];
}
