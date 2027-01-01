// The live data, loaded once from /api/city, and what every section derives from it.
import { esc, full, dayLabel, dateLabel } from './charts.js';
import { adapt, ageOf } from './adapt.js';

async function load() {
  const res = await fetch('/api/city');
  if (!res.ok) throw new Error(res.status === 503 ? 'The first collection has not finished yet. Try again in a few minutes.' : `The data could not be loaded (HTTP ${res.status}).`);
  return adapt(await res.json());
}

export const S = await load().catch((e) => {
  document.getElementById('load-error').textContent = e.message;
  document.getElementById('load-error').hidden = false;
  throw e;
});
// Every section draws in this same task, so none is shown half-drawn.
document.documentElement.classList.add('ready');

export const $ = (id) => document.getElementById(id);
export const sum = (a) => a.reduce((x, y) => x + y, 0);
// The days are complete UTC days ending yesterday, so trends end on the last one.
export const DAYS = S.days, N = DAYS.length, LAST = N - 1, END = DAYS[N - 1];
export const REG = {
  'crates.io': { label: 'crates.io', color: '--c-crates' },
  npm: { label: 'npm', color: '--c-npm' },
  pypi: { label: 'PyPI', color: '--c-pypi' },
  docker: { label: 'Docker Hub', color: '--c-docker' },
};
export const STATUS = { launched: 'Launched', active: 'Launched, in active development', pending: 'In development' };
export const statusIcon = (s) => `<svg class="st st-${s}" role="img" aria-label="${STATUS[s]}"><title>${STATUS[s]}</title><use href="#i-${s}"/></svg>`;
export const window7 = (d, end = LAST) => sum(d.slice(Math.max(0, end - 6), end + 1));
export const window30 = (d, end = LAST) => sum(d.slice(Math.max(0, end - 29), end + 1));

// A measured dependency count: '46', '21+' for a lower bound, null where nobody could count.
export const depCount = (c) => (c == null || c.total === null ? null : `${full(c.total)}${c.compiled_in === null ? '+' : ''}`);

export const live = S.projects.filter((p) => p.status !== 'pending');
for (const p of S.projects) {
  const withSeries = p.packages.filter((k) => k.daily);
  p.daily = withSeries.length ? DAYS.map((_, i) => sum(withSeries.map((k) => k.daily[i]))) : null;
  const counted = p.packages.filter((k) => k.total != null);
  p.total = counted.length ? sum(counted.map((k) => k.total)) : null;
  p.starHistory = Array.isArray(p.starred);
  p.starred = p.starred || [];
  p.marks = [...new Map([...(p.releases || []), ...p.packages.flatMap((k) => k.versions || [])].map((r) => [r.date, r])).values()].sort((a, b) => a.date.localeCompare(b.date));
}
export const packages = live.flatMap((p) => p.packages.map((k) => ({ ...k, project: p })));
export const regDaily = {}, regTotal = {}, regCount = {};
for (const r of Object.keys(REG)) {
  const ks = packages.filter((k) => k.reg === r);
  regCount[r] = ks.length;
  const s = ks.filter((k) => k.daily);
  regDaily[r] = s.length ? DAYS.map((_, i) => sum(s.map((k) => k.daily[i]))) : null;
  const t = ks.filter((k) => k.total != null);
  regTotal[r] = t.length ? sum(t.map((k) => k.total)) : null;
}
export const cityDaily = DAYS.map((_, i) => sum(Object.values(regDaily).filter(Boolean).map((d) => d[i])));
export const cityTotal = sum(Object.values(regTotal).filter((v) => v != null));
export const allStars = live.flatMap((p) => p.starred).sort();
// Stars are shown only as collected: '—' for a repository with no count yet, never 0.
export const starsOf = (p) => (p.stars == null ? '—' : full(p.stars));
export const starsTotal = live.some((p) => p.stars != null) ? sum(live.map((p) => p.stars ?? 0)) : null;
export const starHistory = live.some((p) => p.starHistory);
export const dependents = live.flatMap((p) => (p.dependents || []).map((d) => ({ ...d, project: p })));
export const pct = (a, b) => (b > 0 ? ((a - b) / b) * 100 : null);
export const delta = (a, b) => {
  const v = pct(a, b);
  if (v == null) return `<span class="delta flat">no earlier period</span>`;
  const dir = v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'flat';
  return `<span class="delta ${dir}">${dir === 'flat' ? '' : `<svg aria-hidden="true"><use href="#i-${dir}"/></svg>`}${v > 0 ? '+' : ''}${v.toFixed(1)}%<span class="sr"> ${dir === 'up' ? 'up' : dir === 'down' ? 'down' : 'unchanged'}</span></span>`;
};
export const takenLabel = `${dateLabel(S.taken.slice(0, 10))}, ${S.taken.slice(11, 16)} UTC`;
export const age = () => ageOf(S.taken, Date.now());
// The registries whose packages report counts, named for a "collected" line.
export const counted = (regs) => regs.filter((r) => regTotal[r] != null).map((r) => REG[r].label).join(', ') || 'none yet';
export const src = (names) => `${names} · collected ${age()}`;
export const logo = (p, cls = 'logo') => `<span class="${cls}" aria-hidden="true">${p.logo ? `<img alt="" width="20" height="20" src="data:image/svg+xml;utf8,${encodeURIComponent(p.logo)}">` : esc(p.name[0].toUpperCase())}</span>`;
export { esc, full, dayLabel, dateLabel };
