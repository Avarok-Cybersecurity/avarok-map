#!/usr/bin/env node
// node scripts/lighthouse-gate.mjs <min-score 0..1> <report.json>...
// Groups Lighthouse JSON reports by form factor, takes each category's median
// score across the runs, prints them with what each run's performance score is
// made of, and exits 1 if any is below the minimum.
import { readFileSync } from 'node:fs';

const [minArg, ...files] = process.argv.slice(2);
const min = Number(minArg);
if (!(min > 0 && min <= 1) || files.length === 0) {
  process.stderr.write('usage: lighthouse-gate.mjs <min-score 0..1> <report.json>...\n');
  process.exit(2);
}
const median = (xs) => {
  const s = xs.slice().sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const METRICS = { FCP: 'first-contentful-paint', LCP: 'largest-contentful-paint', TBT: 'total-blocking-time', SI: 'speed-index', CLS: 'cumulative-layout-shift' };
const groups = new Map();
for (const f of files) {
  const r = JSON.parse(readFileSync(f, 'utf8'));
  if (r.runtimeError) throw new Error(`${f}: ${r.runtimeError.message}`);
  const form = r.configSettings.formFactor;
  if (!groups.has(form)) groups.set(form, []);
  groups.get(form).push(r.categories);
  process.stdout.write(`     ${form} ${Object.entries(METRICS).map(([name, id]) => `${name} ${r.audits[id].displayValue}`).join(', ')}\n`);
}
let failed = false;
for (const [form, runs] of groups) {
  for (const id of ['performance', 'accessibility', 'best-practices', 'seo']) {
    const scores = runs.map((c) => c[id]?.score);
    if (scores.some((s) => typeof s !== 'number')) throw new Error(`${form}: no ${id} score`);
    const m = median(scores);
    const ok = m >= min;
    failed ||= !ok;
    process.stdout.write(`${ok ? 'ok  ' : 'FAIL'} ${form} ${id}: ${Math.round(m * 100)} (runs: ${scores.map((s) => Math.round(s * 100)).join(', ')})\n`);
  }
}
process.exit(failed ? 1 : 0);
