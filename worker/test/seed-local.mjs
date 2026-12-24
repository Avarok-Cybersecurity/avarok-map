#!/usr/bin/env node
// node test/seed-local.mjs <out.sql>
// The documents a collection over the recorded test answers builds, as SQL for
// a local D1 (wrangler d1 execute --local), so CI can measure the page without
// reaching any registry.
import { writeFileSync } from 'node:fs';
import { readConfig } from '../src/collect.mjs';
import { collectUntilIdle, d1, env, fakeFetch, routes } from './collect-fixtures.mjs';

const out = process.argv[2];
if (!out) {
  process.stderr.write('usage: seed-local.mjs <out.sql>\n');
  process.exit(2);
}
const db = d1();
const config = readConfig(env);
await collectUntilIdle({ db, fetcher: fakeFetch(routes).fetcher, config });
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const rows = db.raw.exec('SELECT path, etag, built_at, body FROM documents ORDER BY path')[0].values;
writeFileSync(out, ['DELETE FROM documents;', ...rows.map((r) => `INSERT INTO documents (path, etag, built_at, body) VALUES (${r.map(q).join(', ')});`)].join('\n') + '\n');
process.stdout.write(`${rows.length} documents written to ${out}\n`);
