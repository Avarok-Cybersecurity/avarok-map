// The package managers behind lib/deps/measure.mjs. Each call works in its own
// new directory and runs no downloaded code: cargo tree only resolves, npm
// unpacks with install scripts off, pip accepts only wheels and installs none.
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { CARGO_TREE_FORMAT } from '../deps/parse.mjs';
import { SOURCE_ONLY, standInWheel } from '../deps/source-only.mjs';

const exec = promisify(execFile);

export function packageTools({ workDir, python, timeoutMs }) {
  const run = async (cmd, args, cwd) => (await exec(cmd, args, { cwd, timeout: timeoutMs, maxBuffer: 1 << 28 })).stdout;
  const fresh = (label) => mkdtemp(join(workDir, `${label}-`));
  const cargoTree = (args, cwd) => run('cargo', ['tree', '--prefix', 'none', '--format', CARGO_TREE_FORMAT, ...args], cwd);

  async function writeStandIns(out) {
    await mkdir(out);
    for (const spec of SOURCE_ONLY) {
      const { file, dir, contents } = standInWheel(spec);
      const source = await fresh('stand-in');
      await mkdir(join(source, dir));
      for (const [name, text] of Object.entries(contents)) await writeFile(join(source, dir, name), text);
      await run(python, ['-I', '-m', 'zipfile', '-c', join(out, file), dir], source);
    }
  }

  return {
    async cargoTree({ probe, name, version, triple }) {
      const dir = await fresh('cargo');
      await mkdir(join(dir, 'src'));
      await writeFile(join(dir, 'src/lib.rs'), '');
      await writeFile(join(dir, 'Cargo.toml'), `[package]\nname = "${probe}"\nversion = "0.0.0"\nedition = "2021"\n\n[dependencies]\n"${name}" = "=${version}"\n\n[workspace]\n`);
      return cargoTree(['--edges', 'normal,build', '--target', triple], dir);
    },

    async npmInstalled({ probe, name, version, os, cpu, libc }) {
      const dir = await fresh('npm');
      await writeFile(join(dir, 'package.json'), JSON.stringify({ name: probe, version: '0.0.0', private: true, dependencies: { [name]: version } }));
      await run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', `--os=${os}`, `--cpu=${cpu}`, `--libc=${libc}`], dir);
      const lock = JSON.parse(await readFile(join(dir, 'node_modules/.package-lock.json'), 'utf8'));
      const contents = await Promise.all(Object.keys(lock.packages).map((path) => npmContents(join(dir, path), path)));
      return { lock, contents };
    },

    // The dependency tree of the WebAssembly crate an npm package is built from,
    // at the tag of its version; null when its repository has no such crate.
    async npmCargoTree({ name, version }) {
      const { repository } = await (await get(`https://registry.npmjs.org/${name.replace('/', '%2f')}/${version}`, timeoutMs)).json();
      const repo = /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(repository?.url ?? '')?.[1];
      if (!repo) return null;
      const lock = await fetch(`https://raw.githubusercontent.com/${repo}/v${version}/Cargo.lock`, { signal: AbortSignal.timeout(timeoutMs) });
      if (lock.status === 404) return null;
      if (!lock.ok) throw new Error(`${repo} v${version}: HTTP ${lock.status}`);
      const dir = await fresh('source');
      await run('git', ['clone', '--quiet', '--depth', '1', '--branch', `v${version}`, `https://github.com/${repo}.git`, 'source'], dir);
      const metadata = JSON.parse(await run('cargo', ['metadata', '--locked', '--no-deps', '--format-version', '1', '--manifest-path', join(dir, 'source/Cargo.toml')], dir));
      const crates = metadata.packages.filter((p) => p.targets.some((t) => t.crate_types.includes('cdylib'))).map((p) => p.name);
      if (crates.length === 0) return null;
      if (crates.length > 1) throw new Error(`${repo} v${version}: expected one cdylib crate, found ${crates.join(', ')}`);
      const stdout = await cargoTree(['--locked', '--manifest-path', join(dir, 'source/Cargo.toml'), '--package', crates[0], '--edges', 'normal,no-proc-macro',
        '--target', 'wasm32-unknown-unknown'], dir);
      return { crate: crates[0], stdout };
    },

    async pipReport({ name, version }) {
      const dir = await fresh('pip');
      const standIns = join(dir, 'stand-ins');
      await writeStandIns(standIns);
      await run(python, ['-I', '-m', 'pip', 'install', '--dry-run', '--ignore-installed', '--quiet', '--disable-pip-version-check', '--no-input',
        '--only-binary', ':all:', '--find-links', standIns, '--python-version', '3.12', '--implementation', 'cp', ...MANYLINUX, '--target', join(dir, 'none'),
        '--report', join(dir, 'report.json'), `${name}==${version}`], dir);
      return JSON.parse(await readFile(join(dir, 'report.json'), 'utf8'));
    },

    async wheelFiles({ url }) {
      const dir = await fresh('wheel');
      const local = url.startsWith('file:');
      const file = local ? fileURLToPath(url) : join(dir, 'package.whl');
      if (!local) await download(url, file, timeoutMs);
      return (await run('unzip', ['-Z1', file], dir)).split('\n').filter((n) => n !== '');
    },

    // The dependency tree of the crate a wheel was built from, out of the
    // Cargo.lock in the source distribution; null when there is none. Only
    // `normal` edges without procedural macros: what is inside the binary.
    async wheelCargoTree({ name, version, triple }) {
      const info = await (await get(`https://pypi.org/pypi/${name}/${version}/json`, timeoutMs)).json();
      const sdist = info.urls.find((u) => u.packagetype === 'sdist' && u.filename.endsWith('.tar.gz'));
      if (!sdist) return null;
      const dir = await fresh('sdist');
      await download(sdist.url, join(dir, 'source.tar.gz'), timeoutMs);
      await run('tar', ['-xzf', 'source.tar.gz'], dir);
      const [top] = (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory());
      const root = join(dir, top.name);
      const pyproject = await readFile(join(root, 'pyproject.toml'), 'utf8').catch(() => '');
      const maturin = /^\[tool\.maturin\]\n([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(pyproject)?.[1];
      if (maturin === undefined) return null;
      const manifest = /^manifest-path\s*=\s*"([^"]+)"/m.exec(maturin)?.[1] ?? 'Cargo.toml';
      const features = /^features\s*=\s*\[([^\]]*)\]/m.exec(maturin)?.[1].match(/"([^"]+)"/g)?.map((f) => f.slice(1, -1)) ?? [];
      const crate = /^\[package\][\s\S]*?^name\s*=\s*"([^"]+)"/m.exec(await readFile(join(root, manifest), 'utf8'))[1];
      const stdout = await cargoTree(['--locked', '--manifest-path', join(root, manifest), '--package', crate, '--edges', 'normal,no-proc-macro',
        '--target', triple, ...(features.length ? ['--features', features.join(',')] : [])], dir);
      return { crate, stdout };
    },
  };
}

// One installed package: its name, its files, and its list of bundled packages.
async function npmContents(dir, path) {
  const files = (await readdir(dir, { recursive: true })).filter((f) => !/(^|\/)node_modules\//.test(f));
  const lists = files.filter((f) => /^LICEN[CS]E-3RD-PARTY(\.\w+)?$/i.test(f));
  const thirdParty = (await Promise.all(lists.map((f) => readFile(join(dir, f), 'utf8')))).join('\n');
  return { name: path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length), files, thirdParty };
}

const MANYLINUX = ['manylinux_2_28_x86_64', 'manylinux_2_17_x86_64', 'manylinux2014_x86_64'].flatMap((p) => ['--platform', p]);

async function get(url, timeoutMs) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

async function download(url, file, timeoutMs) {
  await writeFile(file, Buffer.from(await (await get(url, timeoutMs)).arrayBuffer()));
}
