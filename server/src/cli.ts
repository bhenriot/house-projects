// node server/dist/cli.js backup DIR | restore DIR NAME. In production through scripts/run.sh.
import path from 'node:path';
import Database from 'better-sqlite3';
import { backup, restore } from './backup.js';
import { loadConfig } from './config.js';
import { DB_FILE } from './db/index.js';

const { DATA_DIR } = loadConfig();
const [job, dir, name] = process.argv.slice(2);

try {
  if (job === 'backup' && dir) {
    const db = new Database(path.join(DATA_DIR, DB_FILE), { fileMustExist: true, timeout: 5000 });
    const saved = await backup(db, DATA_DIR, dir);
    db.close();
    console.log(`backup ${saved.name}: ${saved.projects} projects, ${saved.pictures} pictures`);
    if (saved.missing.length) throw new Error(`${saved.missing.length} picture files are missing from the data folder: ${saved.missing.slice(0, 3).join(', ')}`);
  } else if (job === 'restore' && dir && name) {
    const done = await restore(DATA_DIR, dir, name);
    console.log(`restored ${name}: ${done.projects} projects, ${done.pictures} pictures`);
    if (done.before) console.log(`what was there before is in ${done.before}`);
  } else {
    throw new Error('usage: cli.js backup DIR | restore DIR NAME');
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
