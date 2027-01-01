// The whole pipeline offline from recorded fixtures: two runs give identical
// bytes, concurrency changes nothing, and the committed files are exactly what
// city.yaml + the collected and measured data produce (the same rule as build-city --check).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { collect } from '../lib/collect/collect.mjs';
import { loadCity } from '../lib/city/load.mjs';
import { canonicalJson } from '../lib/canonical-json.mjs';
import { replayFetcher } from '../lib/io/fetcher.mjs';
import { buildOutputs } from '../lib/build/outputs.mjs';
import { countsFor, root, fixturesDir, cityText, assets } from './helpers.mjs';

const city = loadCity(cityText);
const collectJson = async (concurrency) => canonicalJson((await collect(city, replayFetcher(fixturesDir), { concurrency })).collected);

test('collection from fixtures is byte-identical across runs and concurrency', async () => {
  const a = await collectJson(1);
  assert.equal(a, await collectJson(1));
  assert.equal(a, await collectJson(6));
  assert.ok(!/T\d{2}:\d{2}:\d{2}/.test(a), 'no times of day recorded');
});

test('building twice gives identical bytes for every output', async () => {
  const collected = JSON.parse(await collectJson(1));
  const a = buildOutputs(city, collected, countsFor(city, collected), assets);
  const b = buildOutputs(city, collected, countsFor(city, collected), assets);
  assert.deepEqual(a.map((o) => o.path), b.map((o) => o.path));
  a.forEach((o, i) => assert.ok(o.bytes.equals(b[i].bytes), o.path));
});

test('every committed generated file is what city.yaml + data/collected.json produce', () => {
  const collected = JSON.parse(readFileSync(resolve(root, 'data/collected.json'), 'utf8'));
  const measured = JSON.parse(readFileSync(resolve(root, 'data/dependencies.json'), 'utf8'));
  for (const { path, bytes } of buildOutputs(city, collected, measured, assets)) {
    assert.ok(readFileSync(resolve(root, path)).equals(bytes), `${path} drifted; run npm run build-city`);
  }
});

test('a figure missing from its cited file stops the build', async () => {
  const collected = JSON.parse(await collectJson(1));
  const broken = structuredClone(city);
  broken.projects.find((p) => p.headline.source?.includes('/blob/')).headline.text = '999× faster than everything';
  assert.throws(() => buildOutputs(broken, collected, countsFor(city, collected), assets), /999x not found/);
});
