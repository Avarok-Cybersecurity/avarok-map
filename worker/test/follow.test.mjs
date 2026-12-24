// Following avarok-map main: the pin moves only to a full SHA whose data the
// Worker can read, and the script leaves the file untouched otherwise.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pinTo } from '../scripts/follow-main.mjs';
import { fixture, root } from './helpers.mjs';

const base = readFileSync(resolve(root, 'wrangler.base.json'), 'utf8');
const SHA = 'a'.repeat(40);
const projects = fixture('catalog-projects.json');
const portfolio = fixture('catalog-portfolio.json');

test('the pin moves to a full SHA when the data at it parses, and nothing else in the file changes', () => {
  const { text, projects: n } = pinTo(base, SHA, projects, portfolio);
  assert.equal(JSON.parse(text).vars.AVAROK_MAP_REF, SHA);
  assert.equal(n, projects.projects.length);
  assert.equal(text.replace(SHA, JSON.parse(base).vars.AVAROK_MAP_REF), base);
});

test('an invalid projects.json, portfolio.json or ref blocks the bump', () => {
  assert.throws(() => pinTo(base, SHA, { ...projects, schema_version: 99 }, portfolio), /schema_version/);
  assert.throws(() => pinTo(base, SHA, { ...projects, projects: [{ id: 'x' }] }, portfolio));
  assert.throws(() => pinTo(base, SHA, projects, { categories: 'no' }));
  assert.throws(() => pinTo(base, 'main', projects, portfolio), /full commit SHA/);
  assert.throws(() => pinTo(base, SHA.slice(0, 7), projects, portfolio), /full commit SHA/);
});

test('the script exits non-zero and leaves wrangler.base.json as it was when the data is invalid', () => {
  const dir = mkdtempSync(join(tmpdir(), 'city-follow-'));
  mkdirSync(join(dir, 'scripts'));
  mkdirSync(join(dir, 'src'));
  for (const f of ['scripts/follow-main.mjs', 'src/parse.mjs', 'wrangler.base.json']) copyFileSync(resolve(root, f), join(dir, f));
  writeFileSync(join(dir, 'bad.json'), JSON.stringify({ ...projects, schema_version: 99 }));
  writeFileSync(join(dir, 'portfolio.json'), JSON.stringify(portfolio));
  assert.throws(() => execFileSync('node', [join(dir, 'scripts/follow-main.mjs'), SHA, join(dir, 'bad.json'), join(dir, 'portfolio.json')], { stdio: 'pipe' }));
  assert.equal(readFileSync(join(dir, 'wrangler.base.json'), 'utf8'), base);
  writeFileSync(join(dir, 'good.json'), JSON.stringify(projects));
  execFileSync('node', [join(dir, 'scripts/follow-main.mjs'), SHA, join(dir, 'good.json'), join(dir, 'portfolio.json')], { stdio: 'pipe' });
  assert.equal(JSON.parse(readFileSync(join(dir, 'wrangler.base.json'), 'utf8')).vars.AVAROK_MAP_REF, SHA);
});
