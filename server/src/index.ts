import path from 'node:path';
import { ClaudeCli } from './ai/claude.js';
import { Worker } from './ai/worker.js';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { DB_FILE, migrate, openDb } from './db/index.js';
import { cleanPictures } from './pictures/store.js';

const config = loadConfig();
const db = openDb(path.join(config.DATA_DIR, DB_FILE));
migrate(db);

const { CLAUDE_BIN: bin, CLAUDE_MODEL: model, CLAUDE_TIMEOUT_S: timeoutS, CLAUDE_CODE_OAUTH_TOKEN: token } = config;
const worker = token ? new Worker(db, new ClaudeCli({ bin, model, timeoutS, token })) : undefined;
const app = await buildApp(config, db, undefined, worker);
if (worker) worker.log = app.log;
await app.listen({ port: config.PORT, host: config.HOST });
worker?.start();

const clean = () => cleanPictures(db, config.DATA_DIR).catch((e) => app.log.error(e, 'old pictures not removed'));
void clean();
setInterval(clean, 24 * 3600_000);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    worker?.stop();
    await app.close();
    db.close();
    process.exit(0);
  });
}
