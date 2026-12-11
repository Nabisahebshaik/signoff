// Storage: Postgres when DATABASE_URL is set (production), SQLite file otherwise (local dev).
// Both adapters expose the same tiny async API: all(), get(), run().
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'INR',
  default_terms TEXT NOT NULL DEFAULT '',
  pw_hash TEXT NOT NULL,
  mcp_key TEXT UNIQUE NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  share_token TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL,
  data TEXT NOT NULL,
  total REAL NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL DEFAULT 'app',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sent_at TEXT,
  first_viewed_at TEXT,
  last_viewed_at TEXT,
  view_count INTEGER NOT NULL DEFAULT 0,
  decided_at TEXT,
  accepted_by TEXT,
  decline_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_proposals_user ON proposals(user_id);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  proposal_id TEXT NOT NULL,
  type TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_proposal ON events(proposal_id);
`;

async function makePostgres(url) {
  const { default: pg } = await import('pg');
  const ssl = /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false };
  // Optional PG_SCHEMA keeps SignOff's tables in their own schema, so it can share a database with other apps.
  const schema = process.env.PG_SCHEMA || '';
  if (schema && !/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error('PG_SCHEMA must be lowercase letters, digits or _');
  if (schema) {
    const setup = new pg.Client({ connectionString: url, ssl });
    await setup.connect();
    await setup.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
    await setup.end();
  }
  const pool = new pg.Pool({ connectionString: url, ssl, ...(schema ? { options: `-c search_path=${schema}` } : {}) });
  const conv = (sql) => { let i = 0; return sql.replace(/\?/g, () => `$${++i}`); };
  for (const stmt of SCHEMA.split(';').map((s) => s.trim()).filter(Boolean)) await pool.query(stmt);
  return {
    kind: schema ? `postgres:${schema}` : 'postgres',
    all: async (sql, p = []) => (await pool.query(conv(sql), p)).rows,
    get: async (sql, p = []) => (await pool.query(conv(sql), p)).rows[0],
    run: async (sql, p = []) => { await pool.query(conv(sql), p); },
  };
}

async function makeSqlite(file) {
  const { default: Database } = await import('better-sqlite3');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA);
  return {
    kind: 'sqlite',
    all: async (sql, p = []) => db.prepare(sql).all(...p),
    get: async (sql, p = []) => db.prepare(sql).get(...p),
    run: async (sql, p = []) => { db.prepare(sql).run(...p); },
  };
}

export async function openDb() {
  if (process.env.DATABASE_URL) return makePostgres(process.env.DATABASE_URL);
  return makeSqlite(process.env.SQLITE_PATH || path.resolve('data/signoff.db'));
}
