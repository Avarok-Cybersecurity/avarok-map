// Stage B outputs: JSON-LD, llms.txt, the card's "Replaces" line, and the rule
// that public text never names internal tooling.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { projectJsonLd } from '../lib/build/jsonld.mjs';
import { llmsTxt } from '../lib/build/llms.mjs';
import { replacedText } from '../lib/render/card.mjs';
import { staleGenerated, GENERATED_DIRS } from '../lib/build/outputs.mjs';
import { root } from './helpers.mjs';

const publisher = { name: 'Avarok', url: 'https://avarok.net' };
const replacement = (name, version, license) => ({ name, url: `https://crates.io/crates/${name}`, registry: `crates.io:${name}`, license, reference_version: version, benchmark: null, reasons_obsoleted: [] });
const project = (over = {}) => ({
  id: 'p', name: 'P', category: 'c', headline: 'Fast.', site: 'https://p.avarok.net', repo: 'https://github.com/o/p',
  packages: [{ registry: 'crates.io', name: 'p', url: 'https://crates.io/crates/p', version: '1.2.0' }],
  latest_release: null, last_commit: { sha: 'a'.repeat(40), date: '2026-12-20T10:00:00Z' }, status: 'active',
  replaces: [replacement('old', '2.0', 'GPL-3.0-only')], dependencies: null, ...over,
});

test('JSON-LD is SoftwareApplication + Product and states replacements with isSimilarTo and mentions only', () => {
  const doc = projectJsonLd(project(), publisher);
  assert.deepEqual(doc['@type'], ['SoftwareApplication', 'Product']);
  assert.equal(doc.url, 'https://p.avarok.net');
  assert.deepEqual(doc.sameAs, ['https://github.com/o/p', 'https://crates.io/crates/p']);
  assert.equal(doc.softwareVersion, '1.2.0');
  assert.equal(doc.dateModified, '2026-12-20');
  assert.deepEqual(doc.isSimilarTo.map((x) => x.name), ['old']);
  assert.deepEqual(doc.mentions, doc.isSimilarTo);
  assert.ok(!JSON.stringify(doc).includes('isBasedOn'));
});

test('JSON-LD omits what is not known and skips projects with no public address', () => {
  const doc = projectJsonLd(project({ site: null, packages: [], replaces: [], last_commit: null }), publisher);
  assert.equal(doc.url, 'https://github.com/o/p');
  for (const k of ['sameAs', 'softwareVersion', 'dateModified', 'isSimilarTo', 'mentions']) assert.ok(!(k in doc), k);
  assert.equal(projectJsonLd(project({ site: null, repo: null }), publisher), null);
});

test('the replaces text lists every name with its version and each licence once', () => {
  assert.equal(replacedText([replacement('im', '15.1.0', 'MPL-2.0+'), replacement('im-rc', '15.1.0', 'MPL-2.0+')]), 'im 15.1.0, im-rc 15.1.0 · MPL-2.0+');
});

test('llms.txt lists every project under its category with its replacement', () => {
  const portfolio = {
    title: 'T', subtitle: 'S', publisher, as_of: '2026-12-24', live_stats: 'https://stats.example',
    categories: [{ id: 'c', title: 'Cat', subtitle: 'sub' }],
    projects: [project(), project({ id: 'q', name: 'Q', site: null, repo: null, replaces: [], status: 'pending', headline: 'Soon' })],
  };
  const text = llmsTxt(portfolio);
  assert.match(text, /^# T\n/);
  assert.match(text, /## Cat\n\nsub\n\n- \[P\]\(https:\/\/p\.avarok\.net\): Fast\. Launched, in active development; replaces old 2\.0 · GPL-3\.0-only; source: https:\/\/github\.com\/o\/p\.\n- Q: Soon\. In development\.\n/);
});

test('a generated directory with a file the build no longer makes is stale', () => {
  const dir = GENERATED_DIRS[0];
  const outputs = [{ path: `${dir}/a.json` }];
  const only = (names) => (d) => (d === dir ? names : []);
  assert.deepEqual(staleGenerated(only(['a.json']), outputs), []);
  assert.deepEqual(staleGenerated(only(['a.json', 'gone.json']), outputs), [`${dir}/gone.json`]);
});

test('no generated or curated public file names internal tooling', () => {
  const files = ['city.yaml', 'llms.txt', 'README.md', 'data/portfolio.json', 'data/projects.json', 'out/avarok-map.svg',
    ...readdirSync(resolve(root, 'data/jsonld')).map((f) => `data/jsonld/${f}`)];
  for (const f of files) {
    const text = readFileSync(resolve(root, f), 'utf8');
    for (const word of [/\brefresh/i, /\bledger\b/i, /\bskill\b/i, /claude/i]) assert.ok(!word.test(text), `${f} contains ${word}`);
  }
});

test('every card of a project that replaces something says so in the committed infographic', () => {
  const svg = readFileSync(resolve(root, 'out/avarok-map.svg'), 'utf8');
  const portfolio = JSON.parse(readFileSync(resolve(root, 'data/portfolio.json'), 'utf8'));
  const withReplaces = portfolio.projects.filter((p) => p.replaces.length);
  assert.ok(withReplaces.length > 0);
  for (const p of withReplaces) assert.ok(svg.includes(`>Replaces ${p.replaces[0].name} `), p.id);
});

test('measured counts reach llms.txt and the JSON-LD; one not known in full is not given as a number', () => {
  const count = (version, total, compiledIn) => ({ version, total, compiled_in: compiledIn });
  const withCounts = (target) => project({ dependencies: { ours: count('1.0', 3, 0), target, other_targets: [], summary: 'dependencies: 3, old 46' } });
  const doc = projectJsonLd(withCounts(count('2.0', 46, 0)), publisher);
  assert.equal(doc.additionalProperty.value, 3);
  assert.equal(doc.isSimilarTo[0].additionalProperty.value, 46);
  assert.equal(projectJsonLd(withCounts(count('2.0', 11, null)), publisher).isSimilarTo[0].additionalProperty, undefined);
  assert.equal(projectJsonLd(project(), publisher).additionalProperty, undefined);
  const portfolio = { title: 'T', subtitle: 's', publisher, as_of: 'd', live_stats: null, categories: [{ id: 'c', title: 'Cat', subtitle: 'sub' }], projects: [{ ...withCounts(count('2.0', 46, 0)), category: 'c' }] };
  assert.match(llmsTxt(portfolio), /; dependencies: 3, old 46; source:/);
});
