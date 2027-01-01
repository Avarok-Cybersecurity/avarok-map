// data/dependencies.json (written by scripts/count-dependencies.mjs) -> what the
// generated files say about it. The sentences are made here only; the page,
// llms.txt and the sites repeat `summary` instead of wording their own. Pure.
import { meetsRule, ourPackageFor, targetOf } from '../deps/measure.mjs';

export const MEASURED_IN = 'https://github.com/Avarok-Cybersecurity/avarok-map/blob/main/data/dependencies.json';

// A count without its package list; `compiled_in` null makes `total` a lower bound.
const counted = ({ packages: _omit, ...numbers }) => numbers;
const figure = ({ total, compiled_in }) => (total === null ? 'not counted' : compiled_in === null ? `at least ${total}` : String(total));

// -> null for a project that replaces nothing or is not published.
export function dependenciesOf(spec, packages, measured) {
  const expected = spec.replaces.map((r) => ({ name: r.name, target: targetOf(r) })).map((x) => ({ ...x, ours: ourPackageFor(packages, x.target.registry) })).filter((x) => x.ours !== null);
  if (expected.length === 0) return null;
  const m = measured.projects[spec.id];
  const at = (k) => `${k?.registry}:${k?.name}@${k?.version}`;
  const stale = !m || at(m.ours) !== at(expected[0].ours) || [m.target, ...m.other_targets].map(at).join() !== expected.map((x) => at(x.target)).join();
  if (stale) throw new Error(`${spec.id}: data/dependencies.json does not hold ${at(expected[0].ours)} against ${expected.map((x) => at(x.target)).join(', ')}; run npm run count-dependencies`);
  return {
    ours: counted(m.ours),
    target: counted(m.target),
    other_targets: m.other_targets.map(counted),
    platform: m.platform,
    measured_at: m.measured_at,
    summary: `dependencies: ${figure(m.ours)}, ${expected[0].name} ${figure(m.target)}`,
  };
}

// city.yaml's replaces entries, with a supply-chain reason on each whose target
// has measurably more dependencies. Derived, so it can never outlive the numbers.
export function withSupplyChainReason(replaces, dependencies) {
  if (dependencies === null) return replaces;
  const { ours } = dependencies;
  return replaces.map((r, i) => {
    const target = [dependencies.target, ...dependencies.other_targets][i];
    if (ours.total === 0 && target.total === 0) return r;
    if (meetsRule({ ours, target }) !== true) return r;
    const text = `${ours.total} ${ours.total === 1 ? 'dependency' : 'dependencies'} on all levels; ${r.name} ${target.version} has ${figure(target)}`;
    return { ...r, reasons_obsoleted: [...r.reasons_obsoleted, { kind: 'supply-chain', text, source: MEASURED_IN }] };
  });
}
