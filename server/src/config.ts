// All runtime config comes from the environment (.env in development). Secrets never live in the repo.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const Env = z.object({
  PORT: z.coerce.number().int().default(8340),
  HOST: z.string().default('127.0.0.1'),
  DATA_DIR: z.string().default(path.join(repoRoot, 'data')),
  WEB_DIST: z.string().default(path.join(repoRoot, 'web/dist')),
  LOG_LEVEL: z.string().default('info'),
  CLAUDE_BIN: z.string().default('claude'),
  CLAUDE_MODEL: z.string().default('sonnet'),
  CLAUDE_TIMEOUT_S: z.coerce.number().int().positive().default(420),
  CLAUDE_CODE_OAUTH_TOKEN: z.string().trim().default(''),
});

export type Config = z.infer<typeof Env>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return Env.parse(env);
}
