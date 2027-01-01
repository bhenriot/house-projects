// npm run seed: fills an empty development database with the six projects.
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { DB_FILE, migrate, openDb } from '../src/db/index.js';
import { seedSix } from './six.js';

const config = loadConfig();
if (process.env.NODE_ENV === 'production') throw new Error('Development only. Production starts empty.');
const db = openDb(path.join(config.DATA_DIR, DB_FILE));
migrate(db);
if (db.prepare('SELECT COUNT(*) FROM projects').pluck().get()) {
  console.error(`${config.DATA_DIR} already has projects. Nothing changed.`);
  process.exit(1);
}
await seedSix(db, config.DATA_DIR);
console.log(`Six projects added to ${config.DATA_DIR}`);
db.close();
