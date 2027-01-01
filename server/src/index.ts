import path from 'node:path';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { DB_FILE, migrate, openDb } from './db/index.js';

const config = loadConfig();
const db = openDb(path.join(config.DATA_DIR, DB_FILE));
migrate(db);

const app = await buildApp(config, db);
await app.listen({ port: config.PORT, host: config.HOST });

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    await app.close();
    db.close();
    process.exit(0);
  });
}
