// Unreleased work never appears in this public repository, not even by name.
// The names are a deny-list kept out of git: the NEVER_PUBLIC environment
// variable (comma-separated; a CI secret) or a gitignored .never-public file
// (one per line). With neither, the test fails rather than pass vacuously.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadCity } from '../lib/city/load.mjs';
import { root, cityText } from './helpers.mjs';

export function denyList(env, fileText) {
  const raw = env ?? fileText;
  if (raw === null) throw new Error('set NEVER_PUBLIC or create .never-public (see .gitignore)');
  const names = raw.split(/[,\n]/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (names.length === 0) throw new Error('the never-public deny-list is empty');
  return names;
}

export function hits(names, files) {
  return files.flatMap(({ path, text }) => names.filter((n) => text.toLowerCase().includes(n)).map((n) => `${path}: name #${names.indexOf(n) + 1}`));
}

test('no tracked file names any never-public project', () => {
  const file = resolve(root, '.never-public');
  const names = denyList(process.env.NEVER_PUBLIC ?? null, existsSync(file) ? readFileSync(file, 'utf8') : null);
  const paths = execFileSync('git', ['-C', root, 'ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const files = paths.filter((p) => existsSync(resolve(root, p))).map((p) => ({ path: p, text: readFileSync(resolve(root, p)).toString('latin1') }));
  // Report positions, never the names: the test output is public too.
  assert.deepEqual(hits(names, files), []);
});

test('the deny-list check finds a name in any case, and refuses to run without a list', () => {
  assert.deepEqual(hits(['secretproj'], [{ path: 'a', text: 'x SecretProj y' }, { path: 'b', text: 'clean' }]), ['a: name #1']);
  assert.throws(() => denyList(null, null), /NEVER_PUBLIC/);
  assert.throws(() => denyList(' , ', null), /empty/);
  assert.deepEqual(denyList('A, b', null), ['a', 'b']);
});

test('city.yaml has no project without a public repo', () => {
  const noRepo = cityText.replace(/\n    repo: [^\n]+/, '\n    repo: null');
  assert.notEqual(noRepo, cityText, 'the mutation applied');
  assert.throws(() => loadCity(noRepo), /repo/);
});
