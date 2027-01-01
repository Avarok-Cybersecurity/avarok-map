// Counting: each registry's output is read as the rule says, a wrong reading
// fails, and what the generated files say follows from the numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cargoPackages, isCompiled, npmPackages, pipPackages } from '../lib/deps/parse.mjs';
import { SOURCE_ONLY, standInWheel } from '../lib/deps/source-only.mjs';
import { comparisonsFor, countPackage, meetsRule, ourPackageFor, targetOf, withStableDate } from '../lib/deps/measure.mjs';
import { dependenciesOf, withSupplyChainReason } from '../lib/build/dependencies.mjs';
import { root } from './helpers.mjs';

const TREE = ['dependency-probe v0.0.0 (/work/cargo-x)|', 'new v0.1.0|', 'log v0.4.35|', 'memchr v2.8.4|', 'derive v1.0.0 (proc-macro)|', 'memchr v2.8.4| (*)', 'memchr v1.0.0|', ''].join('\n');
const PROBE = { probe: 'dependency-probe', self: 'new@0.1.0' };

test('cargo: distinct packages besides the probe and the package; two versions are two packages', () => {
  assert.deepEqual(cargoPackages(TREE, PROBE), ['derive@1.0.0', 'log@0.4.35', 'memchr@1.0.0', 'memchr@2.8.4']);
});

test('cargo: a tree of something else, or an unknown line, is an error and never a count', () => {
  assert.throws(() => cargoPackages(TREE, { ...PROBE, self: 'new@0.2.0' }), /new@0\.2\.0 is not in the tree/);
  assert.throws(() => cargoPackages(TREE, { ...PROBE, probe: 'other' }), /is not the root/);
  assert.throws(() => cargoPackages(`${TREE}error: no network`, PROBE), /unexpected line/);
});

test('cargo: a crate from the same source tree is part of the package, not a dependency', () => {
  const wheel = 'x-py v0.1.0 (/w/crates/x-py)|\nx-core v0.1.0 (/w/crates/x-core)|\nmemchr v2.8.4|\n';
  assert.deepEqual(cargoPackages(wheel, { probe: 'x-py', self: null }), ['memchr@2.8.4']);
});

test('npm: what was installed, nested and aliased copies included', () => {
  const packages = { 'node_modules/@o/new': { version: '1.0.0' }, 'node_modules/a': { version: '1.0.0' }, 'node_modules/@o/new/node_modules/a': { version: '2.0.0' }, 'node_modules/b': { name: '@o/real', version: '3.0.0' } };
  assert.deepEqual(npmPackages({ packages }, { self: '@o/new@1.0.0' }), ['@o/real@3.0.0', 'a@1.0.0', 'a@2.0.0']);
  assert.throws(() => npmPackages({ packages }, { self: '@o/new@1.0.1' }), /is not installed/);
});

test('pip: names compare as PyPI compares them', () => {
  const report = { install: [{ metadata: { name: 'My_Pkg', version: '1' } }, { metadata: { name: 'Dep.One', version: '2' } }] };
  assert.deepEqual(pipPackages(report, { self: 'my-pkg@1' }), ['dep-one@2']);
  assert.throws(() => pipPackages(report, { self: 'other@1' }), /not in the report/);
});

test('a wheel is compiled when it holds a library', () => {
  assert.equal(isCompiled(['a/__init__.py', 'a/_a.abi3.so']), true);
  assert.equal(isCompiled(['a/libx.so.1.2']), true);
  assert.equal(isCompiled(['a/__init__.py', 'a/also.py']), false);
});

const report = { install: [{ metadata: { name: 'x', version: '1' }, download_info: { url: 'u' } }] };
const wheel = (files, tree) => ({ pipReport: async () => report, wheelFiles: async () => files, wheelCargoTree: async () => tree });

test('pypi: what is compiled in counts; where nobody says what it is, it is not known, never zero', async () => {
  const x = { registry: 'pypi', name: 'x', version: '1' };
  const ours = await countPackage(x, wheel(['x.so'], { crate: 'x-py', stdout: 'x-py v1.0.0 (/w)|\nlibc v0.2.1|\n' }));
  assert.deepEqual([ours.total, ours.installed, ours.compiled_in, ours.packages], [1, 0, 1, ['libc@0.2.1']]);
  const unknown = await countPackage(x, wheel(['x.so'], null));
  assert.deepEqual([unknown.total, unknown.compiled_in], [0, null]);
  const pure = await countPackage(x, wheel(['x.py'], null));
  assert.deepEqual([pure.total, pure.compiled_in], [0, 0]);
  assert.equal((await countPackage({ registry: 'github', name: 'o/x', version: '1' }, {})).total, null);
});

const installed = (contents) => ({ lock: { packages: { 'node_modules/@o/x': { version: '1' }, 'node_modules/b': { version: '2' } } }, contents });
const npm = (contents, tree) => ({ npmInstalled: async () => installed(contents), npmCargoTree: async () => tree });
const X = { registry: 'npm', name: '@o/x', version: '1' };

test('npm: the crates behind the WebAssembly count, and a bundle is at least what it lists', async () => {
  const plain = { name: '@o/x', files: ['index.js'], thirdParty: '' };
  const ours = await countPackage(X, npm([plain], { crate: 'x-wasm', stdout: 'x-wasm v1.0.0 (/w)|\nserde v1.0.1|\n' }));
  assert.deepEqual([ours.total, ours.compiled_in, ours.packages], [2, 1, ['b@2', 'serde@1.0.1']]);
  const pure = await countPackage(X, npm([plain], null));
  assert.deepEqual([pure.total, pure.compiled_in], [1, 0]);
  const binary = await countPackage(X, npm([plain, { name: 'b', files: ['b.node'], thirdParty: '' }], null));
  assert.deepEqual([binary.total, binary.compiled_in], [1, null]);
  const bundle = await countPackage(X, npm([{ ...plain, thirdParty: 'MIT\n  - doT.js; Copyright\n  - es6-promise;\n      Copyright\n' }], null));
  assert.deepEqual([bundle.total, bundle.compiled_in, bundle.packages], [3, null, ['b@2', 'doT.js', 'es6-promise']]);
});

const n = (total, compiled_in = 0) => ({ total, compiled_in });
test('the rule: fewer than the target, or none against none', () => {
  assert.equal(meetsRule({ ours: n(3), target: n(46) }), true);
  assert.equal(meetsRule({ ours: n(0), target: n(0) }), true);
  assert.equal(meetsRule({ ours: n(2), target: n(2) }), false);
  assert.equal(meetsRule({ ours: n(5), target: n(0) }), false);
  assert.equal(meetsRule({ ours: n(36), target: n(11, null) }), null);
  assert.equal(meetsRule({ ours: n(0), target: n(null, null) }), null);
});

test('ours is the package on the target\'s registry; a date moves only with a result', () => {
  const packages = [{ registry: 'crates.io', name: 'a' }, { registry: 'pypi', name: 'a' }];
  assert.equal(ourPackageFor(packages, 'pypi').registry, 'pypi');
  assert.equal(ourPackageFor(packages, 'github').registry, 'crates.io');
  assert.equal(ourPackageFor([], 'npm'), null);
  assert.deepEqual(targetOf({ registry: 'npm:@o/x', reference_version: '1' }), { registry: 'npm', name: '@o/x', version: '1' });
  assert.equal(withStableDate({ v: 1, measured_at: 'then' }, { v: 1, measured_at: 'now' }).measured_at, 'then');
  assert.equal(withStableDate({ v: 1, measured_at: 'then' }, { v: 2, measured_at: 'now' }).measured_at, 'now');
});

const count = (registry, name, version, total, compiled_in = 0) => ({ registry, name, version, total, installed: total, compiled_in, packages: ['p@1'] });
const spec = { id: 'new', replaces: [{ name: 'old', registry: 'crates.io:old', reference_version: '2.0', reasons_obsoleted: [] }] };
const mine = [{ registry: 'crates.io', name: 'new', version: '1.0' }];
const measured = (ours, target) => ({ projects: { new: { ours: count('crates.io', 'new', '1.0', ours), target: count('crates.io', 'old', '2.0', ...target), other_targets: [], platform: 'x', measured_at: 'd' } } });
const reasons = (ours, target) => withSupplyChainReason(spec.replaces, dependenciesOf(spec, mine, measured(ours, target)))[0].reasons_obsoleted.map((r) => r.text);

test('the sentence and the reason follow the numbers; no reason where ours is not lower', () => {
  const d = dependenciesOf(spec, mine, measured(3, [46]));
  assert.equal(d.summary, 'dependencies: 3, old 46');
  assert.equal(d.ours.packages, undefined);
  assert.equal(dependenciesOf(spec, mine, measured(3, [11, null])).summary, 'dependencies: 3, old at least 11');
  assert.equal(dependenciesOf(spec, mine, measured(0, [null, null])).summary, 'dependencies: 0, old not counted');
  assert.deepEqual(reasons(3, [46]), ['3 dependencies on all levels; old 2.0 has 46']);
  assert.deepEqual(reasons(1, [2]), ['1 dependency on all levels; old 2.0 has 2']);
  for (const [o, t] of [[5, [0]], [2, [2]], [0, [0]], [36, [11, null]], [0, [null, null]]]) assert.deepEqual(reasons(o, t), []);
});

test('a package that replaces nothing is counted alone; an image or a repository is not counted', () => {
  const alone = { id: 'new', replaces: [] };
  assert.deepEqual(comparisonsFor(alone, mine), [{ name: null, target: null, ours: mine[0] }]);
  assert.deepEqual(comparisonsFor(alone, [{ registry: 'docker', name: 'x', version: 'latest' }]), []);
  const held = measured(3, [46]); Object.assign(held.projects.new, { target: null });
  const d = dependenciesOf(alone, mine, held);
  assert.deepEqual([d.target, d.summary], [null, 'dependencies: 3']);
  assert.throws(() => dependenciesOf(alone, mine, measured(3, [46])), /run npm run count-dependencies/);
});

test('numbers of another version stop the build; an unpublished project has none', () => {
  const newer = [{ ...mine[0], version: '1.1' }];
  assert.throws(() => dependenciesOf(spec, newer, measured(3, [46])), /does not hold crates\.io:new@1\.1/);
  assert.throws(() => dependenciesOf(spec, mine, { projects: {} }), /run npm run count-dependencies/);
  assert.equal(dependenciesOf(spec, [], { projects: {} }), null);
});

test('the committed totals are the length of the committed lists', () => {
  const { projects } = JSON.parse(readFileSync(resolve(root, 'data/dependencies.json'), 'utf8'));
  for (const [id, p] of Object.entries(projects)) {
    for (const c of [p.ours, p.target, ...p.other_targets]) if (c && c.total !== null) assert.equal(c.packages.length, c.total, `${id}: ${c.name}`);
  }
});

test('a source-only package: pip gets its declared dependencies, and the source is named by its hash', () => {
  const wheel = standInWheel({ name: 'a-b.c', version: '1.2', requires: ['d>=1'] });
  assert.equal(wheel.file, 'a_b_c-1.2-py3-none-any.whl');
  assert.equal(wheel.dir, 'a_b_c-1.2.dist-info');
  assert.match(wheel.contents.METADATA, /^Name: a-b\.c\nVersion: 1\.2\nRequires-Dist: d>=1$/m);
  for (const { sha256, requires } of SOURCE_ONLY) assert.ok(/^[0-9a-f]{64}$/.test(sha256) && Array.isArray(requires));
});
