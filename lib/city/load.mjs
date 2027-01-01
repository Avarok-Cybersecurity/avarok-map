// Parses city.yaml (YAML 1.2 core schema, unique keys) and validates it against
// schema/city.schema.json, the one statement of its shape. This file adds only
// what a schema cannot express. Nothing falls back to a default.
import { parse } from 'yaml';
import Ajv2020 from 'ajv/dist/2020.js';
import { readFileSync } from 'node:fs';
import { figures, parsePinnedSource } from './figures.mjs';

const schema = JSON.parse(readFileSync(new URL('../../schema/city.schema.json', import.meta.url), 'utf8'));
const validate = new Ajv2020({ allErrors: true, strict: true }).compile(schema);

export function loadCity(text) {
  const doc = parse(text, { schema: 'core', uniqueKeys: true, strict: true, prettyErrors: true });
  const fail = (msg) => { throw new Error(`city.yaml: ${msg}`); };
  if (!validate(doc)) fail(validate.errors.map(describe).join('; '));

  const categoryIds = new Set();
  for (const c of doc.categories) {
    if (categoryIds.has(c.id)) fail(`duplicate category ${c.id}`);
    categoryIds.add(c.id);
  }
  const ids = new Set();
  for (const p of doc.projects) {
    if (ids.has(p.id)) fail(`duplicate project id ${p.id}`);
    ids.add(p.id);
    if (!categoryIds.has(p.category)) fail(`${p.id}: unknown category ${p.category}`);
    pinnedIfFigures(p.headline.text, p.headline.source, `${p.id}.headline`, fail);
    p.replaces.forEach((r, i) => {
      const at = `${p.id}.replaces[${i}]`;
      if (r.benchmark) {
        if (figures(r.benchmark.headline).length === 0) fail(`${at}.benchmark.headline must state a figure`);
        pinnedIfFigures(r.benchmark.headline, r.benchmark.source, `${at}.benchmark`, fail);
      }
      r.reasons_obsoleted.forEach((x, j) => {
        if (x.kind === 'supply-chain') fail(`${at}.reasons_obsoleted[${j}]: supply-chain is added by the build from data/dependencies.json`);
        if (x.kind === 'speed' && figures(x.text).length === 0) fail(`${at}.reasons_obsoleted[${j}]: a speed reason must state a figure`);
        pinnedIfFigures(x.text, x.source, `${at}.reasons_obsoleted[${j}]`, fail);
      });
    });
  }

  return {
    title: doc.city.title,
    subtitle: doc.city.subtitle,
    publisher: { ...doc.city.publisher },
    liveStats: doc.city.live_stats,
    author: { name: doc.city.author.name, career: { ...doc.city.author.career } },
    config: { activeWindowDays: doc.city.active_window_days, siteCheck: doc.collect.site_check, userAgent: doc.collect.user_agent },
    categories: doc.categories.map((c, order) => ({ ...c, order })),
    projects: doc.projects,
  };
}

function pinnedIfFigures(text, source, at, fail) {
  if (figures(text).length && parsePinnedSource(source) === null) {
    fail(`${at}: "${text}" has a figure, so its source must be a GitHub file at a full commit SHA`);
  }
}

function describe(e) {
  const where = e.instancePath || '/';
  if (e.keyword === 'additionalProperties') return `${where} has unknown key ${e.params.additionalProperty}`;
  if (e.keyword === 'required') return `${where} is missing ${e.params.missingProperty}`;
  if (e.keyword === 'enum') return `${where} must be one of ${e.params.allowedValues.join(', ')}`;
  return `${where} ${e.message}`;
}
