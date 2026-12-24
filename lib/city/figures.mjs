// Speed figures in prose ("15.8×", "1.17×–2.21×", "2.8-7x", "12%"), normalised
// so the same figure written with × or x, – or - compares equal.
const FIGURE_RE = /\d+(?:[.,]\d+)?(?:\s?[×x])?(?:\s?[-–]\s?\d+(?:[.,]\d+)?)?\s?(?:[×x](?![a-z0-9])|%)/gi;

export function normaliseFigure(s) {
  return s.replace(/\s+/g, '').replace(/×/g, 'x').replace(/–/g, '-').replace(/,/g, '').toLowerCase();
}

export function figures(text) {
  if (typeof text !== 'string') return [];
  return [...new Set([...text.matchAll(FIGURE_RE)].map((m) => normaliseFigure(m[0])))].sort();
}

// A pinned GitHub file: https://github.com/<owner>/<repo>/blob/<40-hex sha>/<path>[#anchor]
const PINNED_RE = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/blob\/([0-9a-f]{40})\/([^#?]+)(#.*)?$/;

export function parsePinnedSource(url) {
  const m = typeof url === 'string' ? PINNED_RE.exec(url) : null;
  return m ? { repo: m[1], sha: m[2], path: decodeURIComponent(m[3]) } : null;
}

// Every { text, source } pair in the city whose text must be backed by its source.
export function sourcedTexts(city) {
  const out = [];
  for (const p of city.projects) {
    out.push({ where: `${p.id}.headline`, text: p.headline.text, source: p.headline.source });
    p.replaces.forEach((r, i) => {
      if (r.benchmark) out.push({ where: `${p.id}.replaces[${i}].benchmark`, text: r.benchmark.headline, source: r.benchmark.source });
      r.reasons_obsoleted.forEach((x, j) => out.push({ where: `${p.id}.replaces[${i}].reasons_obsoleted[${j}]`, text: x.text, source: x.source }));
    });
  }
  return out;
}

// Fails unless every figure in every sourced text appears in its cited file.
// `sources` maps a pinned URL to { figures } as collected at that commit.
export function checkFigures(city, sources) {
  const problems = [];
  for (const { where, text, source } of sourcedTexts(city)) {
    const wanted = figures(text);
    if (wanted.length === 0) continue;
    const found = sources[source];
    if (!found) { problems.push(`${where}: "${text}" has figures but ${source} was not collected (cite a pinned GitHub file)`); continue; }
    const have = new Set(found.figures);
    const missing = wanted.filter((f) => !have.has(f));
    if (missing.length) problems.push(`${where}: ${missing.join(', ')} not found in ${source}`);
  }
  return problems;
}
