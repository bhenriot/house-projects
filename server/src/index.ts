import path from 'node:path';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { DB_FILE, migrate, openDb } from './db/index.js';
import { cleanPictures } from './pictures/store.js';

const config = loadConfig();
const db = openDb(path.join(config.DATA_DIR, DB_FILE));
migrate(db);

const app = await buildApp(config, db);
await app.listen({ port: config.PORT, host: config.HOST });

const clean = () => cleanPictures(db, config.DATA_DIR).catch((e) => app.log.error(e, 'old pictures not removed'));
void clean();
setInterval(clean, 24 * 3600_000);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    await app.close();
    db.close();
    process.exit(0);
  });
}
