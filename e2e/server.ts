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
import { ClaudeLimitError } from '../server/src/ai/claude.js';
import { Worker } from '../server/src/ai/worker.js';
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

// Plays Claude. 'off', the default: nobody asks it anything. 'busy': no answer until the mode changes.
const ClaudeMode = z.enum(['off', 'busy', 'answer', 'limit', 'fail']);
let mode: z.infer<typeof ClaudeMode> = 'off';
let changed = () => {};
db.function('claude_off', () => (mode === 'off' ? 1 : 0));
db.exec('CREATE TEMP TRIGGER claude_off BEFORE INSERT ON main.jobs WHEN claude_off() BEGIN SELECT RAISE(IGNORE); END');
const estimate = {
  description: 'Insulate the attic floor with 30 cm of glass wool.',
  steps: ['Measure the attic', 'Clear it out', 'Lay the wool'],
  diy: { eur: 1234, note: '80 m² of glass wool at €15' },
  contractor: { eur: 5001, note: '80 m² at €62' },
  assumptions: [
    { label: 'Attic floor area', value: '80', unit: 'm²', about: 'house' },
    { label: 'Insulation', value: 'glass wool, 30 cm', unit: null, about: 'project' },
    { label: 'Existing insulation', value: 'none that has to go', unit: null, about: 'house' },
    { label: 'Access', value: 'through a hatch', unit: null, about: 'house' },
    { label: 'House older than 2 years', value: 'yes', unit: null, about: 'house' },
  ],
  sources: [
    { title: 'Laine de verre 300 mm, prix au m²', url: 'https://www.bricolage.example/laine-de-verre' },
    { title: 'Isolation des combles : prix 2026', url: 'https://prix.example/combles' },
  ],
};
/** The costs of a second look, with the corrected area. */
const second = { ...estimate, assumptions: estimate.assumptions.slice(1), sources: [], diy: { eur: 1470, note: '95 m² at €15' }, contractor: { eur: 5990, note: '95 m² at €62' } };
const worker = new Worker(db, {
  async send(call) {
    while (mode === 'busy') await new Promise<void>((done) => (changed = done));
    if (mode === 'limit') throw new ClaudeLimitError('limit reached', new Date(Date.now() + 3600_000));
    if (mode === 'fail') throw new Error('no answer');
    const again = JSON.parse(call.prompt).last_estimate !== undefined;
    return { data: again ? second : estimate, hits: estimate.sources, stats: { durationMs: 1, turns: 1, searches: [], models: {}, listPriceUsd: 0, limits: [], tools: [], apiKeySource: null } };
  },
});

const config = loadConfig({ WEB_DIST: web, PORT: process.env.PORT, DATA_DIR: dir, LOG_LEVEL: process.env.LOG_LEVEL ?? 'silent', CLAUDE_BIN: 'true' });
const app = await buildApp(config, db, {
  isAllowed: (address) => address === '127.0.0.1',
  ports: 'any',
  resolve: async () => [{ address: '127.0.0.1', family: 4 }],
}, worker);

const setMode = (to: typeof mode) => {
  mode = to;
  changed();
};
app.post('/test/claude', async (req) => setMode(ClaudeMode.parse((req.body as { mode: unknown }).mode)));

const Reset = z.object({ six: z.boolean().default(false), projects: z.array(NewProject).default([]) });
app.post('/test/reset', async (req) => {
  const { six, projects } = Reset.parse(req.body ?? {});
  setMode('off');
  await worker.idle();
  for (const table of ['jobs', 'estimates', 'house_facts', 'project_facts', 'projects', 'pictures', 'staged_pictures', 'steps', 'people', 'comments', 'comment_reads']) db.exec(`DELETE FROM ${table}`);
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
