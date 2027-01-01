// The built app on a throwaway database, for the browser tests. POST /test/reset starts over.
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NewProject } from '@house/shared';
import { z } from 'zod';
import { seedSix } from '../server/dev/six.js';
import { buildApp } from '../server/src/app.js';
import { createProject } from '../server/src/board/projects.js';
import { loadConfig } from '../server/src/config.js';
import { migrate, openDb } from '../server/src/db/index.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'house-e2e-'));
const db = openDb(':memory:');
migrate(db);

// Plays the internet for pasted links: a picture, a page with a preview, and a site that refuses.
const tiles = fs.readFileSync(fileURLToPath(new URL('../design/d3/tiles.jpg', import.meta.url)));
const site = http.createServer((req, res) => {
  if (req.url === '/tiles.jpg') return res.end(tiles);
  if (req.url === '/page') return res.writeHead(200, { 'content-type': 'text/html' }).end('<meta property="og:image" content="/tiles.jpg">');
  return res.writeHead(403).end();
});
await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
const sitePort = (site.address() as AddressInfo).port;

// A copy, so that a test can bring out a "new version" of the app.
const web = path.join(dir, 'web');
fs.cpSync(fileURLToPath(new URL('../web/dist', import.meta.url)), web, { recursive: true });

const config = loadConfig({ WEB_DIST: web, PORT: process.env.PORT, DATA_DIR: dir, LOG_LEVEL: process.env.LOG_LEVEL ?? 'silent', CLAUDE_BIN: 'true' });
const app = await buildApp(config, db, {
  isAllowed: (address) => address === '127.0.0.1',
  ports: 'any',
  resolve: async () => [{ address: '127.0.0.1', family: 4 }],
});

const Reset = z.object({ six: z.boolean().default(false), projects: z.array(NewProject).default([]) });
app.post('/test/reset', async (req) => {
  const { six, projects } = Reset.parse(req.body ?? {});
  for (const table of ['projects', 'pictures', 'staged_pictures', 'steps', 'people', 'comments', 'comment_reads']) db.exec(`DELETE FROM ${table}`);
  db.exec('DELETE FROM sqlite_sequence');
  if (six) await seedSix(db, dir);
  for (const project of projects) createProject(db, project);
  return { site: `http://site.test:${sitePort}` };
});

app.post('/test/new-version', async () => fs.appendFileSync(path.join(web, 'sw.js'), `\n// ${Date.now()}`));

await app.listen({ port: config.PORT, host: '127.0.0.1' });
console.log(`http://127.0.0.1:${config.PORT}`);
process.on('SIGTERM', () => {
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(0);
});
