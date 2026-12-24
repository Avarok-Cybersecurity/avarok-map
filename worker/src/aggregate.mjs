// Series maths. A series is [{ day: 'YYYY-MM-DD', value }] sorted by day.
// Pure functions with known-answer tests.
const DAY_MS = 86_400_000;

export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

function assertSorted(series) {
  for (let i = 1; i < series.length; i++) {
    if (series[i - 1].day >= series[i].day) throw new Error(`series not strictly sorted at ${series[i].day}`);
  }
}

// Every day from `from` to `to` inclusive; a day with no value is 0.
export function zeroFill(series, from, to) {
  assertSorted(series);
  const byDay = new Map(series.map((p) => [p.day, p.value]));
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push({ day: d, value: byDay.get(d) ?? 0 });
  return out;
}

export function cumulative(series) {
  assertSorted(series);
  let total = 0;
  return series.map((p) => ({ day: p.day, value: (total += p.value) }));
}

// Sum of the values in the `days` days ending at `endDay` inclusive.
export function sumWindow(series, endDay, days) {
  const start = addDays(endDay, -(days - 1));
  return series.reduce((s, p) => (p.day >= start && p.day <= endDay ? s + p.value : s), 0);
}

// The last `days` days against the `days` before them. change is the
// relative change, or null when the earlier window is 0 (no growth rate exists).
export function growth(series, endDay, days) {
  const current = sumWindow(series, endDay, days);
  const previous = sumWindow(series, addDays(endDay, -days), days);
  return { days, current, previous, change: previous === 0 ? null : (current - previous) / previous };
}

// Daily increases from running-total snapshots (e.g. all-time Docker pulls):
// the difference between each snapshot and the one before it.
export function deltas(snapshots) {
  assertSorted(snapshots);
  const out = [];
  for (let i = 1; i < snapshots.length; i++) out.push({ day: snapshots[i].day, value: snapshots[i].value - snapshots[i - 1].value });
  return out;
}

// Pointwise sum of several series over the union of their days.
export function sumSeries(list) {
  const m = new Map();
  for (const s of list) for (const p of s) m.set(p.day, (m.get(p.day) ?? 0) + p.value);
  return [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, value]) => ({ day, value }));
}

// Projects whose last 7 days of downloads moved most against the 7 before,
// by absolute change; ties by id. Projects that did not move are left out.
export function topMovers(items, endDay, n) {
  return items
    .map(({ id, series }) => {
      const g = growth(series, endDay, 7);
      return { id, current: g.current, previous: g.previous, delta: g.current - g.previous, change: g.change };
    })
    .filter((m) => m.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || (a.id < b.id ? -1 : 1))
    .slice(0, n);
}

export function latest(series) {
  return series.length ? series[series.length - 1] : null;
}
