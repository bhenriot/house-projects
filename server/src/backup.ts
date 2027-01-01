// Backups: a folder per day with a copy of the database and the pictures in it. A picture never changes, so each
// backup after the first only links to the files the one before it already has: 14 backups take the room of one.
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { DB_FILE, type DB } from './db/index.js';
import { pictureFile, picturesDir, SIZES } from './pictures/store.js';

const KEEP = 14;
const KEEP_SAFETY = 2;
const NIGHTLY = /^\d{4}-\d\d-\d\d_\d{6}$/;
const SAFETY = /^before-restore-\d{4}-\d\d-\d\d_\d{6}$/;

const stamp = () => new Date().toLocaleString('sv').replace(' ', '_').replaceAll(':', '');
const list = (dir: string, kind: RegExp) => fs.readdirSync(dir).filter((name) => kind.test(name)).sort();

/** Opens a copied database, checks it, and lists the picture files it needs. */
function inspect(file: string): { projects: number; files: string[] } {
  const db = new Database(file, { fileMustExist: true });
  try {
    db.pragma('journal_mode = DELETE'); // one file, nothing beside it
    const check = db.pragma('integrity_check', { simple: true });
    if (check !== 'ok') throw new Error(`database copy is damaged: ${check}`);
    const keys = db.prepare('SELECT file_key FROM pictures UNION SELECT file_key FROM staged_pictures').pluck().all() as string[];
    const projects = db.prepare('SELECT COUNT(*) FROM projects WHERE deleted_at IS NULL').pluck().get() as number;
    return { projects, files: keys.flatMap((key) => SIZES.map((size) => pictureFile(key, size))) };
  } finally {
    db.close();
  }
}

export interface Saved {
  name: string;
  projects: number;
  pictures: number;
  /** Picture files the database mentions that aren't on disk. The backup has everything else. */
  missing: string[];
}

/** Safe while the app runs. */
export async function backup(db: DB, dataDir: string, backupsDir: string, prefix = ''): Promise<Saved> {
  const name = prefix + stamp();
  const earlier = [...list(backupsDir, NIGHTLY), ...list(backupsDir, SAFETY)].map((b) => picturesDir(path.join(backupsDir, b))).reverse();
  for (const left of fs.readdirSync(backupsDir)) if (left.endsWith('.partial')) fs.rmSync(path.join(backupsDir, left), { recursive: true });

  const partial = path.join(backupsDir, `${name}.partial`);
  fs.mkdirSync(picturesDir(partial), { recursive: true });
  await db.backup(path.join(partial, DB_FILE));
  const { projects, files } = inspect(path.join(partial, DB_FILE));

  const missing: string[] = [];
  for (const file of files) {
    const source = path.join(picturesDir(dataDir), file);
    const target = path.join(picturesDir(partial), file);
    const size = fs.statSync(source, { throwIfNoEntry: false })?.size;
    const same = earlier.map((dir) => path.join(dir, file)).find((f) => fs.statSync(f, { throwIfNoEntry: false })?.size === size);
    if (size === undefined) missing.push(file);
    else if (same) fs.linkSync(same, target);
    else fs.copyFileSync(source, target);
  }
  fs.renameSync(partial, path.join(backupsDir, name));
  for (const [kind, keep] of [[NIGHTLY, KEEP], [SAFETY, KEEP_SAFETY]] as const)
    for (const old of list(backupsDir, kind).slice(0, -keep)) fs.rmSync(path.join(backupsDir, old), { recursive: true });
  return { name, projects, pictures: files.length / SIZES.length, missing };
}

/** Puts a backup back. The app must be stopped. What was there is saved first, as before-restore-… */
export async function restore(dataDir: string, backupsDir: string, name: string): Promise<{ projects: number; pictures: number; before: string | null }> {
  const from = path.join(backupsDir, name);
  if (path.basename(name) !== name || !fs.existsSync(path.join(from, DB_FILE))) {
    throw new Error(`No backup "${name}". There are: ${[...list(backupsDir, NIGHTLY), ...list(backupsDir, SAFETY)].join(', ') || 'none'}`);
  }
  fs.mkdirSync(picturesDir(dataDir), { recursive: true });
  const live = path.join(dataDir, DB_FILE);
  const next = `${live}.new`;
  fs.copyFileSync(path.join(from, DB_FILE), next);
  const { projects, files } = inspect(next);
  for (const file of files) if (!fs.existsSync(path.join(picturesDir(from), file))) throw new Error(`The backup lacks ${file}. Nothing changed.`);

  let before: string | null = null;
  if (fs.existsSync(live)) {
    const db = new Database(live, { timeout: 1000 });
    try {
      // Only possible when nothing else has it open.
      db.pragma('journal_mode = DELETE');
      before = (await backup(db, dataDir, backupsDir, 'before-restore-')).name;
    } catch (e) {
      if ((e as { code?: string }).code?.startsWith('SQLITE_BUSY')) throw new Error('The app is still running. Stop it first. Nothing changed.', { cause: e });
      // Too damaged to copy properly, which may be why we're here. Keep the file as it is.
      before = `${DB_FILE}.damaged-${stamp()}`;
      fs.copyFileSync(live, path.join(backupsDir, before));
    } finally {
      db.close();
    }
  }

  // Pictures first: until the database is swapped, extra files do no harm.
  for (const file of files) fs.copyFileSync(path.join(picturesDir(from), file), path.join(picturesDir(dataDir), file));
  for (const extra of ['-wal', '-shm']) fs.rmSync(live + extra, { force: true });
  fs.renameSync(next, live);
  const wanted = new Set(files);
  for (const file of fs.readdirSync(picturesDir(dataDir))) if (!wanted.has(file)) fs.rmSync(path.join(picturesDir(dataDir), file));
  return { projects, pictures: files.length / SIZES.length, before };
}
