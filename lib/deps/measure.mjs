// Counts one package the way its registry needs. `tools` does the I/O
// (lib/io/package-tools.mjs); everything here is a decision over its answers.
import { bundledNames, cargoPackages, isCompiled, isCompiledNpm, npmPackages, pipPackages } from './parse.mjs';

export const PLATFORM = Object.freeze({ triple: 'x86_64-unknown-linux-gnu', os: 'linux', cpu: 'x64', libc: 'glibc' });
const PROBE = 'dependency-probe';

// -> { registry, name, version, total, installed, compiled_in, packages }
// `compiled_in` is null when nothing published says everything that is inside;
// `total` is then what is installed and what is known to be inside, a lower bound. Registries without a
// resolver (a git host) give total null.
export async function countPackage({ registry, name, version }, tools) {
  const self = `${name}@${version}`;
  const result = (installed, { names, complete }) => ({
    registry, name, version,
    total: installed.length + names.length,
    installed: installed.length,
    compiled_in: complete ? names.length : null,
    packages: [...installed, ...names],
  });
  switch (registry) {
    case 'crates.io':
      return result(cargoPackages(await tools.cargoTree({ probe: PROBE, name, version, triple: PLATFORM.triple }), { probe: PROBE, self }), NOTHING);
    case 'npm': {
      const { lock, contents } = await tools.npmInstalled({ probe: PROBE, name, version, ...PLATFORM });
      return result(npmPackages(lock, { self }), await builtInto(name, version, contents, tools));
    }
    case 'pypi': {
      const report = await tools.pipReport({ name, version });
      return result(pipPackages(report, { self }), await compiledInto(report, tools));
    }
    default:
      return { registry, name, version, total: null, installed: null, compiled_in: null, packages: [] };
  }
}

const NOTHING = Object.freeze({ names: [], complete: true });

// What is inside the files npm installed: the crates of the WebAssembly the
// package is built from, and what its licence file says it bundles. A compiled
// file of unknown origin, or a bundler's own list, leaves the answer incomplete.
async function builtInto(name, version, contents, tools) {
  const names = new Set();
  let complete = true;
  for (const item of contents) {
    const tree = item.name === name ? await tools.npmCargoTree({ name, version }) : null;
    if (tree !== null) for (const p of cargoPackages(tree.stdout, { probe: tree.crate, self: null })) names.add(p);
    else if (isCompiledNpm(item.files)) complete = false;
    const bundled = bundledNames(item.thirdParty);
    for (const p of bundled) names.add(p);
    if (bundled.length > 0) complete = false;
  }
  return { names: [...names].sort(), complete };
}

// The crates inside every compiled wheel of the report; incomplete as soon as
// one compiled wheel has no Cargo.lock in its source distribution.
async function compiledInto(report, tools) {
  const crates = new Set();
  for (const item of report.install) {
    const { name, version } = item.metadata;
    if (!isCompiled(await tools.wheelFiles({ name, version, url: item.download_info.url }))) continue;
    const tree = await tools.wheelCargoTree({ name, version, triple: PLATFORM.triple });
    if (tree === null) return { names: [], complete: false };
    for (const p of cargoPackages(tree.stdout, { probe: tree.crate, self: null })) crates.add(p);
  }
  return { names: [...crates].sort(), complete: true };
}

// The package of ours that stands in for this target: the same registry, or the
// only one there is.
export function ourPackageFor(packages, targetRegistry) {
  const same = packages.find((p) => p.registry === targetRegistry);
  if (same) return same;
  return packages[0] ?? null;
}

// Registries whose packages can be counted.
const COUNTED = ['crates.io', 'npm', 'pypi'];

// What to count for a project: ours beside each package it replaces, or ours
// alone where it replaces nothing. Empty for a project without such a package.
export function comparisonsFor(spec, packages) {
  const pairs = spec.replaces.map((r) => ({ name: r.name, target: targetOf(r) })).map((x) => ({ ...x, ours: ourPackageFor(packages, x.target.registry) }));
  if (pairs.length > 0) return pairs.filter((x) => x.ours !== null);
  const ours = packages.find((p) => COUNTED.includes(p.registry));
  return ours ? [{ name: null, target: null, ours }] : [];
}

export function targetOf(replaced) {
  const at = replaced.registry.indexOf(':');
  return { registry: replaced.registry.slice(0, at), name: replaced.registry.slice(at + 1), version: replaced.reference_version };
}

// Does ours meet the rule: fewer than the target, or none where it has none?
// null where the target's number is unknown, or only a lower bound that ours is
// not below.
export function meetsRule({ ours, target }) {
  if (target.total === null) return null;
  if (ours.compiled_in !== null && (ours.total < target.total || (ours.total === 0 && target.compiled_in === 0))) return true;
  return target.compiled_in === null ? null : false;
}

// The day stays the day a result was first measured: re-measuring the same
// numbers is no change, so a quiet day makes no commit.
export function withStableDate(previous, next) {
  if (!previous) return next;
  const bare = ({ measured_at: _omit, ...rest }) => JSON.stringify(rest);
  return bare(previous) === bare(next) ? { ...next, measured_at: previous.measured_at } : next;
}
