import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCity } from '../lib/city/load.mjs';
import { cityText } from './helpers.mjs';

const SHA = 'a'.repeat(40);
const PIN = `https://github.com/o/a/blob/${SHA}/README.md`;
const base = (projects) => `
city: { title: T, subtitle: S, publisher: { name: P, url: "https://p.example" }, live_stats: "https://stats.example", author: { name: A, career: { repo: o/career, path: c.json } }, active_window_days: 14 }
collect: { site_check: true, user_agent: u }
categories: [{ id: c, title: C, subtitle: s }]
projects:
${projects}`;
const proj = (extra = '', headline = `{ text: "3× faster than x", source: "${PIN}" }`) =>
  `  - { id: a, name: A, tagline: t, repo: o/a, site: null, category: c, order: 1, status: null, headline: ${headline}, packages: [], replaces: [], site_design: null ${extra} }`;
const replaces = (r) => proj().replace('replaces: []', `replaces: [${r}]`);
const goodReplace = `{ name: x, url: "https://pypi.org/project/x/", registry: "pypi:x", license: GPL-3.0-only, reference_version: "1.0", benchmark: { headline: "3× faster", source: "${PIN}" }, reasons_obsoleted: [{ kind: license, text: "MIT OR Apache-2.0", source: "https://github.com/o/a" }] }`;

test('the committed city.yaml is valid and keeps the owner\'s categories', () => {
  const city = loadCity(cityText);
  const titles = city.categories.map((c) => c.title);
  for (const t of ['Making things right: Copyleft is dead', 'AI / Inference', 'Security']) assert.ok(titles.includes(t), t);
  assert.ok(city.projects.length > 0);
});

test('a well-formed project and replacement load', () => {
  const city = loadCity(base(replaces(goodReplace)));
  assert.equal(city.projects[0].replaces[0].reasons_obsoleted[0].kind, 'license');
});

test('unknown and missing keys fail; duplicate YAML keys fail', () => {
  assert.throws(() => loadCity(base(proj(', colour: red'))), /unknown key colour/);
  assert.throws(() => loadCity(base(proj().replace(', order: 1', ''))), /missing order/);
  assert.throws(() => loadCity(base(proj()).replace('collect: { site_check: true, user_agent: u }', 'collect: { site_check: true }')), /missing user_agent/);
  assert.throws(() => loadCity(base(proj()).replace('title: T,', 'title: T, title: U,')), /[Dd]uplicate|unique/);
});

test('a figure needs a source pinned to a full commit SHA', () => {
  assert.throws(() => loadCity(base(proj('', '{ text: "3× faster", source: "https://github.com/o/a" }'))), /full commit SHA/);
  assert.throws(() => loadCity(base(proj('', '{ text: "3× faster", source: "https://github.com/o/a/blob/main/README.md" }'))), /full commit SHA/);
  assert.doesNotThrow(() => loadCity(base(proj('', '{ text: "A library", source: "https://github.com/o/a" }'))));
});

test('a project without a public repo is refused, and so is a headline without a source', () => {
  assert.throws(() => loadCity(base(proj().replace('repo: o/a', 'repo: null'))), /repo/);
  assert.throws(() => loadCity(base(proj('', '{ text: "A library", source: null }'))), /source/);
});

test('replacements are validated: registry form, reason kinds, sourced speed', () => {
  assert.throws(() => loadCity(base(replaces(goodReplace.replace('"pypi:x"', '"x"')))), /registry/);
  assert.throws(() => loadCity(base(replaces(goodReplace.replace('kind: license', 'kind: vibes')))), /kind/);
  assert.throws(() => loadCity(base(replaces(goodReplace.replace('kind: license, text: "MIT OR Apache-2.0"', 'kind: speed, text: "much quicker"')))), /speed reason must state a figure/);
  assert.throws(() => loadCity(base(replaces(goodReplace.replace('reasons_obsoleted: [{ kind: license, text: "MIT OR Apache-2.0", source: "https://github.com/o/a" }]', 'reasons_obsoleted: []')))), /fewer than 1 items/);
  assert.throws(() => loadCity(base(replaces(goodReplace.replace('headline: "3× faster"', 'headline: "faster"')))), /must state a figure/);
});

test('bad references are refused', () => {
  assert.throws(() => loadCity(base(proj().replace('category: c', 'category: nope'))), /unknown category/);
  assert.throws(() => loadCity(base(`${proj()}\n${proj()}`)), /duplicate project/);
  assert.throws(() => loadCity(base(proj().replace('status: null', 'status: done'))), /status/);
});

const design = (template, glass = true) => `{ template: ${template}, seed: 7, mode: auto, palette: { accent: { light: "#123456", dark: "#abcdef" }, brand: { light: "#000000", dark: "#ffffff" }, neutral: warm }, type: fraunces, hero: number, texture: { grain: fine, field: none }, ${glass ? 'glass: { blur: mid, tint: milk, pattern: reeded }, ' : ''}shape: { radius: soft, border: hairline }, density: regular, motion: subtle }`;
const withDesign = (d) => base(proj().replace('replaces: []', `replaces: [], site_design: ${d}`).replace(', site_design: null', ''));

test('site_design: the final enums, and glass only with aurora and reeded', () => {
  assert.doesNotThrow(() => loadCity(withDesign(design('aurora'))));
  assert.doesNotThrow(() => loadCity(withDesign(design('gazette', false))));
  assert.throws(() => loadCity(withDesign(design('aurora', false))), /glass/);
  assert.throws(() => loadCity(withDesign(design('blueprint'))), /glass|must NOT be valid/);
  assert.throws(() => loadCity(withDesign(design('monolith', false))), /template/);
  assert.throws(() => loadCity(withDesign(design('gazette', false).replace('neutral: warm', 'neutral: tinted'))), /neutral/);
  assert.throws(() => loadCity(withDesign(design('gazette', false).replace('type: fraunces', 'type: archivo'))), /type/);
  assert.throws(() => loadCity(withDesign(design('gazette', false).replace('seed: 7', 'seed: 4294967296'))), /seed/);
});
