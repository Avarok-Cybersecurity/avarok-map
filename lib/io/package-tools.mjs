// The package managers behind lib/deps/measure.mjs. Each call works in its own
// new directory and runs no downloaded code: cargo tree only resolves, npm
// unpacks with install scripts off, pip accepts only wheels and installs none.
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { CARGO_TREE_FORMAT } from '../deps/parse.mjs';

const exec = promisify(execFile);

export function packageTools({ workDir, python, timeoutMs }) {
  const run = async (cmd, args, cwd) => (await exec(cmd, args, { cwd, timeout: timeoutMs, maxBuffer: 1 << 28 })).stdout;
  const fresh = (label) => mkdtemp(join(workDir, `${label}-`));
  const cargoTree = (args, cwd) => run('cargo', ['tree', '--prefix', 'none', '--format', CARGO_TREE_FORMAT, ...args], cwd);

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
      return JSON.parse(await readFile(join(dir, 'node_modules/.package-lock.json'), 'utf8'));
    },

    async pipReport({ name, version }) {
      const dir = await fresh('pip');
      await run(python, ['-I', '-m', 'pip', 'install', '--dry-run', '--ignore-installed', '--quiet', '--disable-pip-version-check', '--no-input',
        '--only-binary', ':all:', '--python-version', '3.12', '--implementation', 'cp', ...MANYLINUX, '--target', join(dir, 'none'),
        '--report', join(dir, 'report.json'), `${name}==${version}`], dir);
      return JSON.parse(await readFile(join(dir, 'report.json'), 'utf8'));
    },

    async wheelFiles({ url }) {
      const dir = await fresh('wheel');
      const file = join(dir, 'package.whl');
      await download(url, file, timeoutMs);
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

const MANYLINUX = ['manylinux_2_28_x86_64', 'manylinux_2_17_x86_64', 'manylinux2014_x86_64'].flatMap((p) => ['--platform', p]);

async function get(url, timeoutMs) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

async function download(url, file, timeoutMs) {
  await writeFile(file, Buffer.from(await (await get(url, timeoutMs)).arrayBuffer()));
}
