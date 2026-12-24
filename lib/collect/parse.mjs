// Pure parsers for the public metadata the collector reads. No I/O here.

export function parseRepo(json) {
  return {
    description: str(json.description),
    homepage: str(json.homepage),
    topics: Array.isArray(json.topics) ? [...json.topics].sort() : [],
    archived: json.archived === true,
    fork: json.fork === true,
    private: json.private === true,
    defaultBranch: json.default_branch,
    htmlUrl: json.html_url,
  };
}

export function parseCommit(json) {
  return { sha: json.sha, date: isoDate(json.commit?.committer?.date) };
}

export function parseRelease(json) {
  if (json.draft || json.prerelease) return null;
  return { tag: json.tag_name, date: isoDate(json.published_at ?? json.created_at) };
}

// Registry answers -> { version, date, repository } or null if nothing is published.
export function parseCrate(json) {
  const crate = json.crate;
  if (!crate) return null;
  const version = crate.max_stable_version ?? crate.max_version ?? null;
  if (!version || version === '0.0.0') return null;
  const v = (json.versions ?? []).find((x) => x.num === version);
  return { version, date: isoDate(v?.created_at ?? crate.updated_at), repository: str(crate.repository) };
}

export function parseNpm(json) {
  const version = json['dist-tags']?.latest;
  if (!version) return null;
  const repo = typeof json.repository === 'string' ? json.repository : json.repository?.url;
  return { version, date: isoDate(json.time?.[version]), repository: str(repo) };
}

export function parsePypi(json) {
  const version = json.info?.version;
  if (!version) return null;
  const files = json.releases?.[version] ?? json.urls ?? [];
  if (files.length === 0) return null;
  const urls = Object.values(json.info.project_urls ?? {});
  if (json.info.home_page) urls.push(json.info.home_page);
  const repository = urls.find((u) => /github\.com\//i.test(u)) ?? null;
  return { version, date: isoDate(files[0].upload_time_iso_8601 ?? files[0].upload_time), repository };
}

export function normaliseRepoUrl(url) {
  if (!url) return null;
  const m = /github\.com[/:]([^/]+)\/([^/#?]+)/i.exec(url);
  if (!m) return null;
  return `${m[1]}/${m[2].replace(/\.git$/i, '')}`.toLowerCase();
}

export function repoUrlMatches(candidate, repo) {
  const n = normaliseRepoUrl(candidate);
  return n !== null && n === repo.toLowerCase();
}

// Root manifests -> registry name guesses. Each guess is verified later
// against the package's own repository field.
export function packageGuesses({ id, cargoToml, packageJson, pyproject }) {
  const guesses = [
    { registry: 'crates.io', name: id },
    { registry: 'npm', name: `@avarok/${id}` },
    { registry: 'pypi', name: id },
  ];
  const cargo = tomlSectionName(cargoToml, 'package');
  if (cargo) guesses.push({ registry: 'crates.io', name: cargo });
  const py = tomlSectionName(pyproject, 'project');
  if (py) guesses.push({ registry: 'pypi', name: py });
  if (packageJson) {
    try {
      const pkg = JSON.parse(packageJson);
      if (typeof pkg.name === 'string' && pkg.private !== true) guesses.push({ registry: 'npm', name: pkg.name });
    } catch { /* an unparsable package.json yields no guess; the README still states the project */ }
  }
  return uniquePackages(guesses);
}

export function uniquePackages(list) {
  const seen = new Set();
  return list.filter((p) => {
    const key = `${p.registry}\u0000${p.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function tomlSectionName(text, section) {
  if (!text) return null;
  const lines = text.split(/\r?\n/);
  let inSection = false;
  for (const line of lines) {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (header) { inSection = header[1].trim() === section; continue; }
    if (!inSection) continue;
    const m = /^\s*name\s*=\s*"([^"]+)"/.exec(line);
    if (m) return m[1];
  }
  return null;
}

// assets/palette.json -> the accent for a dark background, if declared.
export function parsePalette(text) {
  try {
    const p = JSON.parse(text);
    const accent = p?.accent?.dark ?? p?.dark?.accent ?? p?.accent?.light ?? p?.light?.accent ?? null;
    return typeof accent === 'string' && /^#[0-9a-f]{6}$/i.test(accent) ? accent.toLowerCase() : null;
  } catch {
    return null;
  }
}

export const LOGO_CANDIDATES = Object.freeze([
  'assets/mark-ondark.svg', 'assets/logo-ondark.svg', 'assets/mark.svg', 'assets/brand/mark-ondark.svg',
  'assets/brand/mark.svg', 'assets/brand/favicon-ondark.svg', 'assets/logo.svg', 'assets/logo.png', 'assets/mark.png',
]);

export function pickLogo(paths) {
  const available = new Set(paths);
  return LOGO_CANDIDATES.find((c) => available.has(c)) ?? null;
}

function str(v) {
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
}

function isoDate(v) {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(v);
  return m ? m[1] : null;
}

// A career.json (tbraun96 format) -> the author's site and identity profiles,
// in the file's order. Products and other kinds are not profiles of the person.
export function parseAuthor(text) {
  const person = JSON.parse(text).person;
  if (!person || typeof person.website !== 'string' || !Array.isArray(person.profiles)) throw new Error('career file has no person.website and person.profiles');
  const profiles = person.profiles
    .filter((p) => p.kind === 'identity')
    .map((p) => {
      if (typeof p.label !== 'string' || !/^https:\/\//.test(p.url)) throw new Error(`career profile is malformed: ${JSON.stringify(p)}`);
      return { label: p.label, url: p.url };
    });
  return { website: person.website, profiles };
}
