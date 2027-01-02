#!/usr/bin/env node
// node test/seed-local.mjs <out.sql>
// The documents a collection over the recorded test answers builds, as SQL for
// a local D1 (wrangler d1 execute --local), so CI can measure the page without
// reaching any registry. The city in them is grown to twice the projects that
// data/projects.json has today, so a page that slows down as the city grows
// fails here, before it is deployed.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readConfig } from '../src/collect.mjs';
import { collectUntilIdle, d1, env, fakeFetch, routes } from './collect-fixtures.mjs';
import { root } from './helpers.mjs';

const out = process.argv[2];
if (!out) {
  process.stderr.write('usage: seed-local.mjs <out.sql>\n');
  process.exit(2);
}
const db = d1();
const config = readConfig(env);
await collectUntilIdle({ db, fetcher: fakeFetch(routes).fetcher, config });
const today = JSON.parse(readFileSync(resolve(root, '../data/projects.json'), 'utf8')).projects.length;

function grown(city, count) {
  const projects = Array.from({ length: count }, (_, i) => {
    const p = city.projects[i % city.projects.length], copy = Math.floor(i / city.projects.length);
    return copy === 0 ? p : { ...p, id: `${p.id}-${copy}`, name: `${p.name}-${copy}` };
  });
  const of = (status) => projects.filter((p) => p.status === status).length;
  return { ...city, projects, totals: { projects: count, active: of('active'), launched: of('launched'), pending: of('pending') } };
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
// D1 refuses a statement over 100 KB, so a long body is written in parts.
const PART = 50_000;
const rows = db.raw.exec('SELECT path, etag, built_at, body FROM documents ORDER BY path')[0].values;
const sql = rows.flatMap(([path, etag, builtAt, stored]) => {
  const body = path === '/api/city' ? JSON.stringify(grown(JSON.parse(stored), 2 * today)) : stored;
  const rest = Array.from({ length: Math.ceil(body.length / PART) - 1 }, (_, i) => body.slice((i + 1) * PART, (i + 2) * PART));
  return [
    `INSERT INTO documents (path, etag, built_at, body) VALUES (${[path, etag, builtAt, body.slice(0, PART)].map(q).join(', ')});`,
    ...rest.map((part) => `UPDATE documents SET body = body || ${q(part)} WHERE path = ${q(path)};`),
  ];
});
writeFileSync(out, `${['DELETE FROM documents;', ...sql].join('\n')}\n`);
process.stdout.write(`${rows.length} documents written to ${out}, the city with ${2 * today} projects\n`);
