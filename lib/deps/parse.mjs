// What a package manager printed -> the distinct packages it would put on the
// user's machine. Pure: no process is started and no file is read here.

const FIELD = '|';
export const CARGO_TREE_FORMAT = `{p}${FIELD}`;

// `cargo tree --prefix none --format '{p}|'` for a probe project that depends on
// `self` only -> sorted ["name@version", ...] without the probe and `self`. A
// crate with a local path belongs to the probe's own source (a wheel built from
// two crates of one repository), so it is no other package.
export function cargoPackages(stdout, { probe, self }) {
  const found = new Set();
  let root;
  for (const line of stdout.split('\n')) {
    if (line.trim() === '') continue;
    const m = /^(\S+) v(\S+)((?: \([^|]*?\))*)\|/.exec(line);
    if (!m) throw new Error(`cargo tree: unexpected line: ${line}`);
    root ??= m[1];
    if (!/ \((\/|[A-Z]:\\)/.test(m[3])) found.add(`${m[1]}@${m[2]}`);
  }
  if (root !== probe) throw new Error(`cargo tree: the probe ${probe} is not the root`);
  if (self !== null && !found.delete(self)) throw new Error(`cargo tree: ${self} is not in the tree`);
  return [...found].sort();
}

// node_modules/.package-lock.json, npm's own record of what it put there ->
// every package besides `self`.
export function npmPackages(installed, { self }) {
  const found = new Set();
  for (const [path, entry] of Object.entries(installed.packages)) {
    const name = entry.name ?? path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
    found.add(`${name}@${entry.version}`);
  }
  if (!found.delete(self)) throw new Error(`npm: ${self} is not installed`);
  return [...found].sort();
}

const pypiName = (name) => name.toLowerCase().replace(/[-_.]+/g, '-');

// `pip install --dry-run --report -` -> every distribution besides `self`.
export function pipPackages(report, { self }) {
  const found = new Set(report.install.map((i) => `${pypiName(i.metadata.name)}@${i.metadata.version}`));
  const at = self.lastIndexOf('@');
  if (!found.delete(`${pypiName(self.slice(0, at))}@${self.slice(at + 1)}`)) throw new Error(`pip report: ${self} is not in the report`);
  return [...found].sort();
}

// A THIRD-PARTY licence file that lists what was bundled ("  - name; Copyright
// ...") -> the names. Such a list may leave something out: a lower bound.
export const bundledNames = (text) => [...new Set([...text.matchAll(/^\s*- ([@\w./-]+);/gm)].map((m) => m[1]))].sort();

// The file names of an npm package -> whether it carries compiled code.
export const isCompiledNpm = (names) => names.some((n) => /\.(node|wasm)$/.test(n));

// The file names inside a wheel -> whether it carries compiled code.
export const isCompiled = (names) => names.some((n) => /\.(so(\.[\d.]+)?|pyd|dylib|dll|a)$/.test(n));
