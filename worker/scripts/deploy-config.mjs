#!/usr/bin/env node
// node scripts/deploy-config.mjs <d1-database-uuid>  -> writes wrangler.json
// The database id is known only once the deploy workflow has found or created
// the database, so it is injected here rather than committed.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const id = process.argv[2];
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id ?? '')) {
  process.stderr.write('usage: deploy-config.mjs <d1-database-uuid>\n');
  process.exit(2);
}
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(resolve(here, 'wrangler.base.json'), 'utf8'));
delete config.$comment;
if (config.d1_databases.length !== 1) throw new Error('expected exactly one D1 database');
config.d1_databases[0].database_id = id;
writeFileSync(resolve(here, 'wrangler.json'), `${JSON.stringify(config, null, 2)}\n`);
process.stdout.write(`wrangler.json written for D1 ${id}\n`);
