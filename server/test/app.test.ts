import { Health } from '@house/shared';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { migrate, openDb } from '../src/db/index.js';

async function make(env: Record<string, string> = {}) {
  const db = openDb(':memory:');
  migrate(db);
  // `true` stands in for the CLI: exits 0, no usage spent.
  const config = loadConfig({ LOG_LEVEL: 'silent', CLAUDE_BIN: 'true', WEB_DIST: '/nonexistent', CLAUDE_CODE_OAUTH_TOKEN: 'secret-token', ...env });
  return { db, app: await buildApp(config, db) };
}

describe('GET /api/health', () => {
  it('is ok with a database, the CLI and a token, and never shows the token', async () => {
    const { app } = await make();
    const res = await app.inject('/api/health');
    expect(res.statusCode).toBe(200);
    expect(Health.parse(res.json())).toMatchObject({ ok: true, database: { ok: true }, claude: { ok: true } });
    expect(res.body).not.toContain('secret-token');
  });

  it('reports a missing token or CLI but still answers 200', async () => {
    for (const env of [{ CLAUDE_CODE_OAUTH_TOKEN: '' }, { CLAUDE_BIN: '/nonexistent/claude' }]) {
      const { app } = await make(env);
      const res = await app.inject('/api/health');
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ ok: false, database: { ok: true }, claude: { ok: false } });
    }
  });

  it('answers 503 when the database is broken', async () => {
    const { app, db } = await make();
    db.close();
    const res = await app.inject('/api/health');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ ok: false, database: { ok: false } });
  });
});

it('keeps every response out of search engines', async () => {
  const { app } = await make();
  for (const url of ['/api/health', '/nothing', '/robots.txt'])
    expect((await app.inject(url)).headers['x-robots-tag']).toBe('noindex, nofollow');
  expect((await app.inject('/robots.txt')).body).toContain('Disallow: /');
});
