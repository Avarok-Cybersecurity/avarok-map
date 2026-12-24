// The migrations and every statement in store.mjs, against real SQLite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { d1, migrationFiles } from './helpers.mjs';
import * as store from '../src/store.mjs';

test('migrations are numbered, apply in order to an empty database, and create exactly the expected tables', () => {
  const files = migrationFiles();
  files.forEach((f, i) => assert.match(f, new RegExp(`^${String(i + 1).padStart(4, '0')}_[a-z0-9_]+\\.sql$`)));
  const db = d1();
  const tables = db.raw.exec("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")[0].values.flat();
  assert.deepEqual(tables, ['daily', 'documents', 'lists', 'releases', 'tasks']);
  assert.throws(() => d1({ migrate: false }).raw.exec('SELECT * FROM daily'), /no such table/);
});

test('the catalog is one row, replaced whole, and absent until written', async () => {
  const db = d1();
  assert.equal(await store.readCatalog(db), null);
  await store.writeCatalog(db, { as_of: '2026-12-23', projects: [{ id: 'a' }, { id: 'b' }] });
  await store.writeCatalog(db, { as_of: '2026-12-24', projects: [{ id: 'a' }] });
  assert.deepEqual(await store.readCatalog(db), { as_of: '2026-12-24', projects: [{ id: 'a' }] });
  const data = await store.readForModel(db, Date.parse('2026-12-24T00:00:00Z'));
  assert.equal(data.lists.size, 0, 'the catalog is not one of the model\'s lists');
});

test('a list write replaces the list; a task may not make more writes than budgeted', async () => {
  const db = d1();
  const w = (body) => ({ id: 'l', source: 's', nowIso: '2026-12-24T00:00:00.000Z', error: null, notBefore: null, writes: [{ type: 'list', subject: 'crates.io:a', kind: 'versions', body }] });
  await store.recordTask(db, w({ versions: [{ tag: '0.1.0', date: '2026-12-01' }] }));
  await store.recordTask(db, w({ versions: [{ tag: '0.2.0', date: '2026-12-02' }] }));
  const data = await store.readForModel(db, Date.parse('2026-12-24T00:00:00Z'));
  assert.deepEqual(data.lists.get('crates.io:a\u0000versions'), { versions: [{ tag: '0.2.0', date: '2026-12-02' }] });
  const three = { ...w({}), writes: [w({}).writes[0], w({}).writes[0], w({}).writes[0]] };
  await assert.rejects(store.recordTask(db, three), /at most 2 writes/);
});

test('a task writes many rows in one statement, upserts, and records its outcome', async () => {
  const db = d1();
  const before = db.counter.queries;
  const rows = Array.from({ length: 90 }, (_, i) => ({ day: `2026-09-${String((i % 30) + 1).padStart(2, '0')}`, value: i }));
  const unique = [...new Map(rows.map((r) => [r.day, r])).values()];
  await store.recordTask(db, { id: 'crates-daily:a', source: 'crates.io', nowIso: '2026-12-24T00:00:00.000Z', error: null, notBefore: null, writes: [{ type: 'daily', subject: 'crates.io:a', metric: 'downloads', rows: unique }] });
  assert.equal(db.counter.queries - before, 2); // one write and the outcome, in one batch
  await store.recordTask(db, { id: 'crates-daily:a', source: 'crates.io', nowIso: '2026-12-24T01:00:00.000Z', error: null, notBefore: null, writes: [{ type: 'daily', subject: 'crates.io:a', metric: 'downloads', rows: [{ day: '2026-09-01', value: 999 }] }] });
  const data = await store.readForModel(db, Date.parse('2026-12-24T02:00:00Z'));
  assert.equal(data.daily.length, 30);
  assert.equal(data.daily.find((r) => r.day === '2026-09-01').value, 999);
  assert.deepEqual(data.tasks, [{ task: 'crates-daily:a', source: 'crates.io', last_attempt: '2026-12-24T01:00:00.000Z', last_ok: '2026-12-24T01:00:00.000Z', last_error: null, not_before: null }]);
});

test('a failed task keeps its last success and records the error', async () => {
  const db = d1();
  await store.recordTask(db, { id: 't', source: 's', nowIso: '2026-12-24T00:00:00.000Z', error: null, notBefore: null, writes: [] });
  await store.recordTask(db, { id: 't', source: 's', nowIso: '2026-12-24T01:00:00.000Z', error: 'HTTP 503 from x', notBefore: null, writes: [] });
  const [row] = (await store.readForModel(db, Date.parse('2026-12-24T02:00:00Z'))).tasks;
  assert.equal(row.last_ok, '2026-12-24T00:00:00.000Z');
  assert.equal(row.last_error, 'HTTP 503 from x');
  const states = await store.taskStates(db);
  assert.equal(states.get('t').last_attempt, '2026-12-24T01:00:00.000Z');
});

test('history older than the window is not read', async () => {
  const db = d1();
  await store.recordTask(db, { id: 't', source: 's', nowIso: '2026-12-24T00:00:00.000Z', error: null, notBefore: null, writes: [{ type: 'daily', subject: 'x', metric: 'downloads', rows: [{ day: '2025-01-01', value: 1 }, { day: '2026-12-01', value: 2 }] }] });
  const data = await store.readForModel(db, Date.parse('2026-12-24T00:00:00Z'));
  assert.deepEqual(data.daily.map((r) => r.day), ['2026-12-01']);
});

test('releases upsert; documents replace the whole set', async () => {
  const db = d1();
  const w = (rows) => ({ id: 'r', source: 'GitHub API', nowIso: '2026-12-24T00:00:00.000Z', error: null, notBefore: null, writes: [{ type: 'releases', repo: 'o/a', rows }] });
  await store.recordTask(db, w([{ tag: 'v1', published: '2026-12-01', url: 'https://github.com/o/a/releases/tag/v1' }]));
  await store.recordTask(db, w([{ tag: 'v1', published: '2026-12-02', url: 'https://github.com/o/a/releases/tag/v1' }]));
  assert.deepEqual((await store.readForModel(db, Date.parse('2026-12-24T00:00:00Z'))).releases.map((r) => r.published), ['2026-12-02']);

  await store.writeDocuments(db, '2026-12-24T00:00:00.000Z', [{ path: '/api/city', etag: '"1"', body: '{}' }, { path: '/api/projects/gone/series', etag: '"2"', body: '{}' }]);
  await store.writeDocuments(db, '2026-12-24T01:00:00.000Z', [{ path: '/api/city', etag: '"3"', body: '{"x":1}' }]);
  assert.deepEqual(await store.readDocument(db, '/api/city'), { etag: '"3"', built_at: '2026-12-24T01:00:00.000Z', body: '{"x":1}' });
  assert.equal(await store.readDocument(db, '/api/projects/gone/series'), null);
  assert.equal(await store.lastBuilt(db), '2026-12-24T01:00:00.000Z');
  assert.equal(await store.lastBuilt(d1()), null);
});
