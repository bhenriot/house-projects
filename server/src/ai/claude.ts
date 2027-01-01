// Headless Claude Code on Boris's plan (no API key), allowed to search the web and nothing else. Web pages are
// untrusted text, so the run has no file, shell, edit or page-fetch tools, no MCP servers, no settings or CLAUDE.md,
// and starts in an empty directory with an empty home. The CLI lists its tools before it talks to Claude: if that
// list holds anything unexpected (say, after a CLI update), the run is stopped there.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';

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

/** Plan usage limit reached, or Claude is overloaded: wait and try again later, don't fail. */
export class ClaudeLimitError extends Error {
  constructor(message: string, readonly resetsAt: Date | null = null) {
    super(message);
  }
}
/** Output that failed validation, twice. */
export class ClaudeOutputError extends Error {}

export interface ClaudeCall {
  system: string;
  prompt: string;
  schema: z.ZodType;
  effort: 'low' | 'medium' | 'high';
}

export interface SearchHit {
  title: string;
  url: string;
}

export interface RunStats {
  durationMs: number;
  turns: number;
  searches: string[];
  /** Per model, because the CLI runs each search through a model of its own. */
  models: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number; listPriceUsd: number }>;
  /** What the run would cost at API prices. Not billed on a subscription. */
  listPriceUsd: number;
  /** The CLI's own messages about plan limits, as they came. */
  limits: unknown[];
  tools: string[];
  apiKeySource: string | null;
}

export interface ClaudeReply {
  data: unknown;
  hits: SearchHit[];
  stats: RunStats;
}

/** Sends one prompt. Tests use a fake one. */
export interface ClaudeTransport {
  send(call: ClaudeCall): Promise<ClaudeReply>;
}

const ALLOWED_TOOLS = new Set(['WebSearch', 'StructuredOutput']); // StructuredOutput is how --json-schema answers
const LIMIT_RE = /usage limit|session limit|weekly limit|rate.?limit|limit reached|hit your .*limit|quota|too many requests|overloaded|\b(429|529)\b/i;

export function claudeArgs(call: ClaudeCall, model: string): string[] {
  return [
    '-p', // the prompt goes in on stdin, so it never shows in the process list
    '--output-format', 'stream-json',
    '--verbose',
    '--model', model,
    '--effort', call.effort,
    '--tools', 'WebSearch',
    '--allowedTools', 'WebSearch',
    '--permission-mode', 'dontAsk', // anything not allowed above is denied
    '--strict-mcp-config',
    '--setting-sources', '',
    '--disable-slash-commands',
    '--no-chrome',
    '--no-session-persistence',
    '--system-prompt', call.system,
    '--json-schema', JSON.stringify(z.toJSONSchema(call.schema, { target: 'draft-7', unrepresentable: 'any' })),
  ];
}

/**
 * A short list instead of everything we have. With an empty HOME the CLI can't find the login of whoever runs the
 * server, so the token is the only way in.
 */
export function claudeEnv(token: string, home: string, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return {
    PATH: env.PATH,
    LANG: 'C.UTF-8',
    TZ: 'Europe/Paris',
    HOME: home,
    CLAUDE_CODE_OAUTH_TOKEN: token,
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    // Only for checking what is sent, against a local stand-in server.
    ...(env.ANTHROPIC_BASE_URL ? { ANTHROPIC_BASE_URL: env.ANTHROPIC_BASE_URL } : {}),
  };
}

interface Event {
  type?: string;
  subtype?: string;
  tools?: string[];
  mcp_servers?: unknown[];
  apiKeySource?: string;
  message?: { content?: unknown };
  tool_use_result?: unknown;
  rate_limit_info?: { status?: string; resetsAt?: number };
  is_error?: boolean;
  result?: string;
  errors?: unknown[];
  structured_output?: unknown;
  duration_ms?: number;
  num_turns?: number;
  total_cost_usd?: number;
  modelUsage?: Record<string, Partial<Record<'inputTokens' | 'outputTokens' | 'cacheReadInputTokens' | 'cacheCreationInputTokens' | 'costUSD', number>>>;
}

/** Collects the CLI's event stream into one reply. Separate from the process so it can be tested. */
export class EventReader {
  private tools: string[] | null = null;
  private apiKeySource: string | null = null;
  private readonly searches: string[] = [];
  private readonly hits = new Map<string, SearchHit>();
  private readonly limits: unknown[] = [];
  private resetsAt: Date | null = null;
  private rejected = false;
  private final: Event | null = null;

  line(line: string): void {
    if (!line.trim()) return;
    let e: Event;
    try {
      e = JSON.parse(line) as Event;
    } catch {
      return; // not an event
    }
    if (e.type === 'system' && e.subtype === 'init') {
      this.tools = e.tools ?? [];
      this.apiKeySource = e.apiKeySource ?? null;
      const extra = this.tools.filter((t) => !ALLOWED_TOOLS.has(t));
      if (extra.length) throw new Error(`Claude Code offers tools it shouldn't: ${extra.join(', ')}`);
      if (e.mcp_servers?.length) throw new Error('Claude Code loaded MCP servers');
    } else if (e.type === 'rate_limit_event') {
      const info = e.rate_limit_info;
      this.limits.push(info);
      this.rejected = info?.status === 'rejected';
      if (info?.resetsAt) this.resetsAt = new Date(info.resetsAt * 1000);
    } else if (e.type === 'assistant') {
      for (const b of blocks(e)) if (b.type === 'tool_use' && b.name === 'WebSearch') this.searches.push(String(b.input?.query ?? ''));
    } else if (e.type === 'user') {
      collectHits(e.tool_use_result, this.hits);
    } else if (e.type === 'result') {
      this.final = e;
    }
  }

  finish(stderr: string): ClaudeReply {
    const e = this.final;
    if (!e || e.is_error) {
      const text = [e?.result, ...(e?.errors ?? []), stderr].filter(Boolean).join(' ').replace(/sk-ant-\S+/g, '[token]').slice(0, 300);
      if (this.rejected || LIMIT_RE.test(text)) throw new ClaudeLimitError(text || 'limit reached', this.resetsAt);
      throw new Error(`Claude Code failed: ${text || e?.subtype || 'no answer'}`);
    }
    if (!this.tools) throw new Error('Claude Code did not say which tools it had');
    return {
      data: e.structured_output,
      hits: [...this.hits.values()],
      stats: {
        durationMs: e.duration_ms ?? 0,
        turns: e.num_turns ?? 0,
        searches: this.searches,
        models: Object.fromEntries(
          Object.entries(e.modelUsage ?? {}).map(([m, u]) => [
            m,
            { input: u.inputTokens ?? 0, output: u.outputTokens ?? 0, cacheRead: u.cacheReadInputTokens ?? 0, cacheWrite: u.cacheCreationInputTokens ?? 0, listPriceUsd: u.costUSD ?? 0 },
          ]),
        ),
        listPriceUsd: e.total_cost_usd ?? 0,
        limits: this.limits,
        tools: this.tools,
        apiKeySource: this.apiKeySource,
      },
    };
  }
}

interface Block {
  type?: string;
  name?: string;
  input?: { query?: unknown };
}
function blocks(e: Event): Block[] {
  return Array.isArray(e.message?.content) ? (e.message.content as Block[]) : [];
}

/** Finds every {title, url} in a search result, however deep the CLI nests them. */
function collectHits(x: unknown, into: Map<string, SearchHit>): void {
  if (Array.isArray(x)) for (const y of x) collectHits(y, into);
  else if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>;
    if (typeof o.url === 'string' && typeof o.title === 'string') into.set(o.url, { title: o.title, url: o.url });
    else for (const y of Object.values(o)) collectHits(y, into);
  }
}

export class ClaudeCli implements ClaudeTransport {
  constructor(private readonly opts: { bin: string; model: string; timeoutS: number; token: string; onLine?: (line: string) => void }) {}

  async send(call: ClaudeCall): Promise<ClaudeReply> {
    const { bin, model, timeoutS, token, onLine } = this.opts;
    if (!token) throw new Error('CLAUDE_CODE_OAUTH_TOKEN is missing');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'house-claude-'));
    const home = path.join(tmp, 'home');
    const cwd = path.join(tmp, 'work');
    fs.mkdirSync(home);
    fs.mkdirSync(cwd);
    try {
      return await new Promise<ClaudeReply>((resolve, reject) => {
        const reader = new EventReader();
        const child = spawn(bin, claudeArgs(call, model), { cwd, env: claudeEnv(token, home), stdio: ['pipe', 'pipe', 'pipe'] });
        let stderr = '';
        let rest = '';
        let stopped: Error | null = null;
        const stop = (e: Error) => {
          stopped ??= e;
          child.kill('SIGKILL');
        };
        const timer = setTimeout(() => stop(new Error(`Claude timed out after ${timeoutS}s`)), timeoutS * 1000);
        const take = (line: string) => {
          onLine?.(line);
          try {
            reader.line(line);
          } catch (e) {
            stop(e as Error);
          }
        };
        child.stdout.setEncoding('utf8').on('data', (d: string) => {
          const lines = (rest + d).split('\n');
          rest = lines.pop()!;
          lines.forEach(take);
        });
        child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-4000)));
        child.stdin.on('error', () => {}); // the CLI ended before reading it all; 'close' reports why
        child.on('error', stop);
        child.on('close', () => {
          clearTimeout(timer);
          if (rest) take(rest);
          if (stopped) return reject(stopped);
          try {
            resolve(reader.finish(stderr));
          } catch (e) {
            reject(e as Error);
          }
        });
        child.stdin.end(call.prompt);
      });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
}

/** Validates with zod. On a bad answer it asks once more with the problem added; a second one is a ClaudeOutputError. */
export async function askClaude<T>(
  transport: ClaudeTransport,
  call: Omit<ClaudeCall, 'schema'> & { schema: z.ZodType<T> },
): Promise<{ data: T; hits: SearchHit[]; runs: RunStats[] }> {
  const runs: RunStats[] = [];
  let prompt = call.prompt;
  for (;;) {
    const { data, hits, stats } = await transport.send({ ...call, prompt });
    runs.push(stats);
    const parsed = call.schema.safeParse(data);
    if (parsed.success) return { data: parsed.data, hits, runs };
    const problem = z.prettifyError(parsed.error).slice(0, 500);
    if (runs.length === 2) throw new ClaudeOutputError(problem);
    prompt = `${call.prompt}\n\nYour previous answer was rejected: ${problem}\nAnswer again, fixing that.`;
  }
}
