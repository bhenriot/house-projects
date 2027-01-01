import fs from 'node:fs';
import fastifyStatic from '@fastify/static';
import type { Health } from '@house/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { z, ZodError } from 'zod';
import { claudeStatus } from './ai/claude.js';
import type { Worker } from './ai/worker.js';
import { AppError } from './board/projects.js';
import { boardRoutes } from './board/routes.js';
import type { Config } from './config.js';
import { checkDb, type DB } from './db/index.js';
import type { FetchOptions } from './pictures/fetch.js';
import { pictureRoutes } from './pictures/routes.js';
import { pictureStore } from './pictures/store.js';

export const VERSION = process.env.GIT_SHA ?? 'dev';

export async function buildApp(config: Config, db: DB, fetchOptions?: FetchOptions, worker?: Worker): Promise<FastifyInstance> {
  const app = Fastify({ logger: config.LOG_LEVEL === 'silent' ? false : { level: config.LOG_LEVEL } });

  // No login (the home network is the protection), so keep every response out of search engines.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Robots-Tag', 'noindex, nofollow');
  });

  // No login also means another website open in the same browser could send changes here. Browsers label those.
  app.addHook('onRequest', async (req, reply) => {
    const from = req.headers['sec-fetch-site'];
    if (!['GET', 'HEAD'].includes(req.method) && from && from !== 'same-origin' && from !== 'none')
      return reply.code(403).send({ error: 'cross_site' });
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ZodError) return reply.code(400).send({ error: 'invalid', detail: z.prettifyError(err) });
    if (err instanceof AppError) return reply.code(err.statusCode).send({ error: err.code });
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) req.log.error(err);
    return reply.code(status).send({ error: status >= 500 ? 'server' : 'invalid' });
  });

  app.get('/robots.txt', async (_req, reply) => reply.type('text/plain').send('User-agent: *\nDisallow: /\n'));

  // 503 only when the database is broken: without Claude the app still works, `ok` just says something is wrong.
  app.get('/api/health', async (_req, reply): Promise<Health> => {
    const database = checkDb(db);
    const claude = await claudeStatus(config.CLAUDE_BIN, config.CLAUDE_CODE_OAUTH_TOKEN);
    if (!database.ok) reply.code(503);
    return { ok: database.ok && claude.ok, version: VERSION, database, claude };
  });

  boardRoutes(app, db, worker && (() => worker.kick()));
  await pictureRoutes(app, db, pictureStore(db, config.DATA_DIR), fetchOptions);

  if (fs.existsSync(config.WEB_DIST)) {
    await app.register(fastifyStatic, { root: config.WEB_DIST, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'not found' });
    });
  }

  return app;
}
