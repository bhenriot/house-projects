import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { migrations } from './migrations.js';

export type DB = Database.Database;

export const DB_FILE = 'house-projects.db';

export function openDb(file: string): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  return db;
}

/** Applies pending migrations, one transaction each. Returns the ids applied. */
export function migrate(db: DB): number[] {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT, applied_at TEXT)');
  const done = new Set(db.prepare('SELECT id FROM schema_migrations').pluck().all() as number[]);
  const applied: number[] = [];
  for (const m of migrations) {
    if (done.has(m.id)) continue;
    db.transaction(() => {
      db.exec(m.sql);
      db.prepare("INSERT INTO schema_migrations VALUES (?, ?, datetime('now'))").run(m.id, m.name);
    })();
    applied.push(m.id);
  }
  return applied;
}

/** Can the database be read, and is the schema there? */
export function checkDb(db: DB): { ok: boolean; detail: string } {
  try {
    const version = db.prepare('SELECT MAX(id) FROM schema_migrations').pluck().get() as number | null;
    db.prepare('SELECT COUNT(*) FROM projects').get();
    return { ok: true, detail: `schema ${version}` };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}
