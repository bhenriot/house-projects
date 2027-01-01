import type { Board, NewProject, Project } from '@house/shared';
import type { LightMyRequestResponse } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { migrate, openDb } from '../src/db/index.js';
import type { FetchOptions } from '../src/pictures/fetch.js';

/** The app on an empty database in memory. */
export async function makeApp(env: Record<string, string> = {}, fetchOptions?: FetchOptions) {
  const db = openDb(':memory:');
  migrate(db);
  const config = loadConfig({ LOG_LEVEL: 'silent', CLAUDE_BIN: 'true', WEB_DIST: '/nonexistent', DATA_DIR: '/nonexistent', ...env });
  const app = await buildApp(config, db, fetchOptions);

  const send = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object): Promise<LightMyRequestResponse> =>
    app.inject({ method, url, ...(payload && { payload }) });
  const board = async () => (await send('GET', '/api/projects')).json() as Board;
  return {
    app,
    db,
    send,
    board,
    titles: async () => (await board()).projects.map((p) => p.title),
    project: async (id: number) => (await board()).projects.find((p) => p.id === id) as Project,
    add: async (project: NewProject) => (await send('POST', '/api/projects', project)).json().id as number,
  };
}
export type TestApp = Awaited<ReturnType<typeof makeApp>>;
