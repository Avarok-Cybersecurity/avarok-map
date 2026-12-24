// Test doubles for the Worker's two I/O boundaries.
//
// D1: a real SQLite (sql.js) behind the subset of the D1 API the Worker uses
// (prepare/bind/all/first/run/batch). D1 is remote, so tests cannot reach it;
// this runs the same SQL and the same migrations against the same engine, and
// counts statements so the free-plan query budget is checked too.
//
// fetch: a map from URL to a recorded registry answer (test/fixtures).
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const fixture = (name) => JSON.parse(readFileSync(resolve(root, 'test/fixtures', name), 'utf8'));

const SQL = await initSqlJs();

export function migrationFiles() {
  return readdirSync(resolve(root, 'migrations')).filter((f) => f.endsWith('.sql')).sort();
}

export function d1({ migrate = true } = {}) {
  const db = new SQL.Database();
  db.exec('PRAGMA foreign_keys = ON');
  if (migrate) for (const f of migrationFiles()) db.exec(readFileSync(resolve(root, 'migrations', f), 'utf8'));
  const counter = { queries: 0 };
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    _run() {
      counter.queries += 1;
      const st = db.prepare(sql);
      try {
        st.bind(args.map((x) => (x === undefined ? null : x)));
        const rows = [];
        while (st.step()) rows.push(st.getAsObject());
        return rows;
      } finally {
        st.free();
      }
    },
    async all() { return { results: this._run() }; },
    async first() { return this._run()[0] ?? null; },
    async run() { this._run(); return { success: true }; },
  });
  return {
    raw: db,
    counter,
    prepare: (sql) => statement(sql),
    async batch(stmts) {
      db.exec('BEGIN');
      try {
        const out = stmts.map((s) => ({ results: s._run() }));
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

const HTTP = Symbol('http');
export const httpError = (status, body, headers = {}) => ({ [HTTP]: true, status, body, headers });

export function fakeFetch(routes) {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, headers: init.headers });
    const r = routes[url];
    if (r === undefined) return new Response('not found', { status: 404 });
    if (r instanceof Error) throw r;
    // httpError(status, body) marks a non-2xx answer; anything else is a 200 body.
    const [status, body, headers] = r?.[HTTP] ? [r.status, r.body, r.headers] : [200, r, {}];
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  };
  return { fetcher, calls };
}

export const allowAll = { limit: async () => ({ success: true }) };
