import path from 'node:path';
import { loadConfig } from '../config.js';
import { DB_FILE, migrate, openDb } from './index.js';

const config = loadConfig();
const db = openDb(path.join(config.DATA_DIR, DB_FILE));
const applied = migrate(db);
console.log(applied.length ? `applied migrations: ${applied.join(', ')}` : 'schema up to date');
db.close();
