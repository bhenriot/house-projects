import fs from 'node:fs';
import fastifyStatic from '@fastify/static';
import type { Health } from '@house/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { claudeStatus } from './ai/claude.js';
import type { Config } from './config.js';
import { checkDb, type DB } from './db/index.js';

export const VERSION = process.env.GIT_SHA ?? 'dev';

export async function buildApp(config: Config, db: DB): Promise<FastifyInstance> {
  const app = Fastify({ logger: config.LOG_LEVEL === 'silent' ? false : { level: config.LOG_LEVEL } });

  // No login (the home network is the protection), so keep every response out of search engines.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Robots-Tag', 'noindex, nofollow');
  });
  app.get('/robots.txt', async (_req, reply) => reply.type('text/plain').send('User-agent: *\nDisallow: /\n'));

  // 503 only when the database is broken: without Claude the app still works, `ok` just says something is wrong.
  app.get('/api/health', async (_req, reply): Promise<Health> => {
    const database = checkDb(db);
    const claude = await claudeStatus(config.CLAUDE_BIN, config.CLAUDE_CODE_OAUTH_TOKEN);
    if (!database.ok) reply.code(503);
    return { ok: database.ok && claude.ok, version: VERSION, database, claude };
  });

  if (fs.existsSync(config.WEB_DIST)) {
    await app.register(fastifyStatic, { root: config.WEB_DIST, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'not found' });
    });
  }

  return app;
}
