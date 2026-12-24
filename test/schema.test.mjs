// The committed data and coordination files carry exactly the keys their
// schemas declare (a dependency-free check of the shape, not a full validator).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './helpers.mjs';

const read = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));
const keys = (o) => Object.keys(o).sort();

test('portfolio.json has exactly the schema\'s keys, top level and per project', () => {
  const schema = read('schema/portfolio.schema.json');
  const data = read('data/portfolio.json');
  assert.deepEqual(keys(data), [...schema.required].sort());
  const projectKeys = [...schema.$defs.project.required].sort();
  for (const p of data.projects) {
    assert.deepEqual(keys(p), projectKeys, p.id);
    assert.ok(schema.$defs.project.properties.status.enum.includes(p.status));
  }
});

test('every machine file follows the machine schema', () => {
  const schema = read('schema/machine.schema.json');
  const allowed = new Set(Object.keys(schema.properties.work.items.properties));
  const states = schema.properties.work.items.properties.state.enum;
  for (const file of readdirSync(resolve(root, 'coordination/machines')).filter((f) => f.endsWith('.json'))) {
    const m = read(`coordination/machines/${file}`);
    assert.equal(`${m.host}.json`, file);
    for (const k of schema.required) assert.ok(k in m, `${file}: ${k}`);
    for (const w of m.work) {
      for (const k of Object.keys(w)) assert.ok(allowed.has(k), `${file}: unknown key ${k}`);
      assert.ok(states.includes(w.state), `${file}: state ${w.state}`);
      assert.ok(w.summary.length <= 200, `${file}: summary too long`);
    }
  }
});

test('data/projects.json is the public projection of the committed portfolio, nothing more', async () => {
  const { publicProjection } = await import('../lib/build/projects.mjs');
  const { canonicalJson } = await import('../lib/canonical-json.mjs');
  const portfolio = read('data/portfolio.json');
  assert.equal(readFileSync(resolve(root, 'data/projects.json'), 'utf8'), canonicalJson(publicProjection(portfolio)), 'run: npm run build-city');
  const schema = read('schema/projects.schema.json');
  const data = read('data/projects.json');
  assert.deepEqual(keys(data), [...schema.required].sort());
  for (const p of data.projects) {
    assert.deepEqual(keys(p), [...schema.properties.projects.items.required].sort(), p.id);
    for (const k of p.packages) assert.deepEqual(keys(k), ['name', 'registry', 'url', 'version']);
  }
  const text = JSON.stringify(data);
  for (const banned of ['"logo"', '"svg"', '"accent"', '"evidence"', 'status_reason', 'generated_from', 'last_commit']) {
    assert.ok(!text.includes(banned), `${banned} leaked into the public file`);
  }
});
