// The D1 boundary. Every statement the Worker runs is here; callers pass a
// D1Database (or, in tests, an adapter with the same prepare/bind/batch API).
//
// D1 counts every statement against a per-invocation query limit (50 on the
// free plan), so each write is ONE statement however many rows it carries:
// rows travel as a JSON array and SQLite's json_each expands them.
import { addDays } from './aggregate.mjs';
import { HISTORY_DAYS } from './model.mjs';
import { MAX_WRITES } from './tasks.mjs';

// Statements a collection run spends outside its tasks: taskStates 1,
// writeCatalog or readCatalog 1, readForModel 4, writeDocuments 2.
export const FIXED_QUERIES = 8;
// Statements one task spends: its writes and its outcome, in one batch.
export const QUERIES_PER_TASK = MAX_WRITES + 1;

const json = (x) => JSON.stringify(x);
const CATALOG = ['avarok-map', 'catalog'];

export async function writeCatalog(db, catalog) {
  await db.prepare('INSERT INTO lists (subject, kind, body) VALUES (?, ?, ?) ON CONFLICT (subject, kind) DO UPDATE SET body = excluded.body')
    .bind(...CATALOG, json(catalog)).run();
}

export async function readCatalog(db) {
  const row = await db.prepare('SELECT body FROM lists WHERE subject = ? AND kind = ?').bind(...CATALOG).first();
  return row === null ? null : JSON.parse(row.body);
}

export async function taskStates(db) {
  const rows = (await db.prepare('SELECT task, source, last_attempt, last_ok, not_before FROM tasks').all()).results;
  return new Map(rows.map((r) => [r.task, r]));
}

function writeStatement(db, w) {
  if (w.type === 'daily') {
    return db.prepare(`INSERT INTO daily (subject, metric, day, value)
      SELECT ?, ?, value->>0, value->>1 FROM json_each(?) WHERE true
      ON CONFLICT (subject, metric, day) DO UPDATE SET value = excluded.value`)
      .bind(w.subject, w.metric, json(w.rows.map((r) => [r.day, r.value])));
  }
  if (w.type === 'releases') {
    return db.prepare(`INSERT INTO releases (repo, tag, published, url)
      SELECT ?, value->>0, value->>1, value->>2 FROM json_each(?) WHERE true
      ON CONFLICT (repo, tag) DO UPDATE SET published = excluded.published, url = excluded.url`)
      .bind(w.repo, json(w.rows.map((r) => [r.tag, r.published, r.url])));
  }
  if (w.type === 'list') {
    return db.prepare('INSERT INTO lists (subject, kind, body) VALUES (?, ?, ?) ON CONFLICT (subject, kind) DO UPDATE SET body = excluded.body')
      .bind(w.subject, w.kind, json(w.body));
  }
  throw new Error(`unknown write type ${w.type}`);
}

// Applies one task's writes and records its outcome, in one batch. A failure
// keeps last_ok, so what the task last collected stays the value shown;
// `notBefore` is the rate-limit wait the source named, or null.
export async function recordTask(db, { id, source, nowIso, writes, error, notBefore }) {
  if (writes.length > MAX_WRITES) throw new Error(`${id}: a task makes at most ${MAX_WRITES} writes`);
  if (notBefore !== null && (error === null || typeof notBefore !== 'string')) throw new Error(`${id}: notBefore needs an error and an ISO time`);
  const outcome = error === null
    ? db.prepare(`INSERT INTO tasks (task, source, last_attempt, last_ok, last_error, not_before) VALUES (?, ?, ?, ?, NULL, NULL)
        ON CONFLICT (task) DO UPDATE SET source = excluded.source, last_attempt = excluded.last_attempt, last_ok = excluded.last_ok, last_error = NULL, not_before = NULL`)
      .bind(id, source, nowIso, nowIso)
    : db.prepare(`INSERT INTO tasks (task, source, last_attempt, last_ok, last_error, not_before) VALUES (?, ?, ?, NULL, ?, ?)
        ON CONFLICT (task) DO UPDATE SET source = excluded.source, last_attempt = excluded.last_attempt, last_error = excluded.last_error, not_before = excluded.not_before`)
      .bind(id, source, nowIso, error, notBefore);
  await db.batch([...writes.map((w) => writeStatement(db, w)), outcome]);
}

// Everything the model needs, bounded to the last HISTORY_DAYS days.
export async function readForModel(db, nowMs) {
  const since = addDays(new Date(nowMs).toISOString().slice(0, 10), -HISTORY_DAYS);
  const all = async (sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;
  const lists = await all("SELECT subject, kind, body FROM lists WHERE NOT (subject = 'avarok-map' AND kind = 'catalog')");
  return {
    daily: await all('SELECT subject, metric, day, value FROM daily WHERE day >= ? ORDER BY subject, metric, day', since),
    releases: await all('SELECT repo, tag, published, url FROM releases'),
    tasks: await all('SELECT task, source, last_attempt, last_ok, last_error, not_before FROM tasks ORDER BY task'),
    lists: new Map(lists.map((r) => [`${r.subject}\u0000${r.kind}`, JSON.parse(r.body)])),
  };
}

// Replaces every API document in two statements: upsert the current set, then
// drop paths no longer produced (a project that left projects.json).
export async function writeDocuments(db, builtAt, docs) {
  const rows = json(docs.map((d) => [d.path, d.etag, d.body]));
  await db.batch([
    db.prepare(`INSERT INTO documents (path, etag, built_at, body)
      SELECT value->>0, value->>1, ?, value->>2 FROM json_each(?) WHERE true
      ON CONFLICT (path) DO UPDATE SET etag = excluded.etag, built_at = excluded.built_at, body = excluded.body`).bind(builtAt, rows),
    db.prepare('DELETE FROM documents WHERE path NOT IN (SELECT value->>0 FROM json_each(?))').bind(rows),
  ]);
}

export async function readDocument(db, path) {
  return db.prepare('SELECT etag, built_at, body FROM documents WHERE path = ?').bind(path).first();
}

export async function lastBuilt(db) {
  return (await db.prepare('SELECT MAX(built_at) AS built_at FROM documents').first())?.built_at ?? null;
}
