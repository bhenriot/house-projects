import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Is the CLI there, and is there a token to sign in with? Checked without spending a call. */
export async function claudeStatus(bin: string, token: string): Promise<{ ok: boolean; detail: string }> {
  let version: string;
  try {
    version = (await run(bin, ['--version'], { timeout: 10_000 })).stdout.trim();
  } catch {
    return { ok: false, detail: 'Claude CLI not found or not working' };
  }
  return token ? { ok: true, detail: version } : { ok: false, detail: `${version}, not signed in (CLAUDE_CODE_OAUTH_TOKEN missing)` };
}
