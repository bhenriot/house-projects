// Nothing here calls Claude: a fake transport, canned CLI events, and small scripts standing in for the CLI.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Estimate } from '@house/shared';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { claudeArgs, type ClaudeCall, ClaudeCli, claudeEnv, ClaudeLimitError, ClaudeOutputError, type ClaudeTransport, EventReader, type RunStats } from '../src/ai/claude.js';
import { estimateProject, estimatePrompt, scrub } from '../src/ai/estimate.js';

const good = {
  description: 'Add insulation in the attic.',
  steps: ['Measure the attic', 'Lay the rolls'],
  diy: { eur: 2400, note: '80 m² x €30' },
  contractor: { eur: 4800, note: '80 m² x €60, VAT 5.5%' },
  assumptions: [{ label: 'Roof area', value: '80', unit: 'm²', about: 'house' }],
  sources: [
    { title: 'Prices', url: 'https://prix.example/isolation/' },
    { title: 'Invented', url: 'https://nowhere.example/' },
  ],
};
const stats: RunStats = { durationMs: 1, turns: 1, searches: [], models: {}, listPriceUsd: 0, limits: [], tools: ['WebSearch'], apiKeySource: null };
const call: ClaudeCall = { system: 's', prompt: 'p', schema: z.object({ a: z.number() }), effort: 'low' };

function fake(...answers: unknown[]): ClaudeTransport & { prompts: string[] } {
  const prompts: string[] = [];
  return {
    prompts,
    async send(c) {
      prompts.push(c.prompt);
      return { data: answers[prompts.length - 1], hits: [{ title: 'Prices', url: 'https://prix.example/isolation' }], stats };
    },
  };
}

describe('estimateProject', () => {
  it('returns a checked estimate and drops sources that were not in the search results', async () => {
    const r = await estimateProject(fake(good), { title: 'House Roof Insulation' });
    expect(r.estimate.sources.map((s) => s.title)).toEqual(['Prices']);
    expect(r.droppedSources.map((s) => s.title)).toEqual(['Invented']);
    expect(r.runs).toHaveLength(1);
  });

  it('asks once more when the answer is invalid, saying what was wrong, then gives up', async () => {
    const bad = { ...good, diy: { eur: -5, note: 'x' } };
    const t = fake(bad, good);
    expect((await estimateProject(t, { title: 'x' })).runs).toHaveLength(2);
    expect(t.prompts[1]).toContain('diy.eur');
    await expect(estimateProject(fake(bad, undefined), { title: 'x' })).rejects.toThrow(ClaudeOutputError);
  });

  it('accepts no cost only with a reason', () => {
    expect(Estimate.safeParse({ ...good, diy: { eur: null, note: 'Structural work' } }).success).toBe(true);
    expect(Estimate.safeParse({ ...good, diy: { eur: null, note: ' ' } }).success).toBe(false);
  });

  it('sends the last estimate for a re-estimate, without the guess that was corrected', () => {
    expect(estimatePrompt({ title: 'x' })).not.toContain('last_estimate');
    const last = Estimate.parse({ ...good, assumptions: [...good.assumptions, { label: 'Material', value: 'glass wool', unit: null, about: 'project' }] });
    const p = JSON.parse(estimatePrompt({ title: 'x', houseFacts: [{ label: 'roof area', value: '95', unit: 'm²' }], last }));
    expect(p.facts_about_the_house).toEqual(['roof area: 95 m²']);
    expect(p.last_estimate.assumptions).toEqual(['Material: glass wool']);
    expect(p.last_estimate.contractor).toEqual(good.contractor);
  });

  it('sends the facts and the town, but no names, email or domain', () => {
    const p = estimatePrompt({
      title: "Mui's office",
      description: 'Ask boris@example.com, see https://projects.meandfrenchie.com/3. Muir stone, Boris',
      houseFacts: [{ label: 'Roof area', value: '95', unit: 'm²' }],
    });
    expect(p).toContain('Roof area: 95 m²');
    expect(p).toContain('Lodève');
    expect(p).not.toMatch(/\bmui\b|boris|@|meandfrenchie/i);
    expect(scrub('Muir stone')).toBe('Muir stone');
  });
});

describe('the CLI call', () => {
  it('allows web search only, and keeps the prompt and token off the command line', () => {
    const args = claudeArgs({ ...call, prompt: 'PROMPT' }, 'sonnet');
    const after = (flag: string) => args[args.indexOf(flag) + 1];
    expect([after('--tools'), after('--allowedTools'), after('--permission-mode'), after('--setting-sources')]).toEqual(['WebSearch', 'WebSearch', 'dontAsk', '']);
    expect(args).toEqual(expect.arrayContaining(['--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands']));
    expect(args.join(' ')).not.toContain('PROMPT');
  });

  it('gives the CLI the token, an empty home, and nothing else from the server', () => {
    const env = claudeEnv('tok', '/h', { PATH: '/bin', HOME: '/home/claude', ANTHROPIC_API_KEY: 'k', SECRET: 's', CLAUDE_CODE_SESSION_ACCESS_TOKEN: 'x' });
    expect(env).toMatchObject({ PATH: '/bin', HOME: '/h', CLAUDE_CODE_OAUTH_TOKEN: 'tok' });
    expect(Object.keys(env)).not.toEqual(expect.arrayContaining(['ANTHROPIC_API_KEY']));
    expect(env).not.toHaveProperty('SECRET');
    expect(env).not.toHaveProperty('CLAUDE_CODE_SESSION_ACCESS_TOKEN');
  });
});

const init = (tools = ['WebSearch', 'StructuredOutput'], mcp: unknown[] = []) => JSON.stringify({ type: 'system', subtype: 'init', tools, mcp_servers: mcp });
const result = (o: object) => JSON.stringify({ type: 'result', ...o });

describe('EventReader', () => {
  it('stops when the CLI offers any other tool, or an MCP server', () => {
    expect(() => new EventReader().line(init(['WebSearch', 'Bash']))).toThrow(/Bash/);
    expect(() => new EventReader().line(init(undefined, [{ name: 'x' }]))).toThrow(/MCP/);
  });

  it('collects searches, results, tokens and the answer', () => {
    const r = new EventReader();
    r.line(init());
    r.line(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebSearch', input: { query: 'prix isolation' } }] } }));
    r.line(JSON.stringify({ type: 'user', tool_use_result: { query: 'q', results: [{ tool_use_id: 't', content: [{ title: 'A', url: 'https://a.example' }] }, 'text'] } }));
    r.line('not json');
    r.line(result({ structured_output: { a: 1 }, modelUsage: { m: { inputTokens: 5, outputTokens: 7 } } }));
    const reply = r.finish('');
    expect(reply.data).toEqual({ a: 1 });
    expect(reply.hits).toEqual([{ title: 'A', url: 'https://a.example' }]);
    expect(reply.stats.searches).toEqual(['prix isolation']);
    expect(reply.stats.models.m).toMatchObject({ input: 5, output: 7 });
  });

  it('tells a limit from other failures, and hides tokens', () => {
    const limited = new EventReader();
    limited.line(JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: 1_800_000_000 } }));
    limited.line(result({ is_error: true, result: 'stopped' }));
    try {
      limited.finish('');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ClaudeLimitError);
      expect((e as ClaudeLimitError).resetsAt?.getTime()).toBe(1_800_000_000_000);
    }
    expect(() => new EventReader().finish('429 too many requests')).toThrow(ClaudeLimitError);
    const other = () => new EventReader().finish('bad token sk-ant-oat01-abc');
    expect(other).toThrow('bad token [token]');
    expect(other).not.toThrow(ClaudeLimitError);
  });
});

describe('ClaudeCli with a stand-in program', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'house-test-'));
  const cli = (body: string, timeoutS = 10) => {
    const bin = path.join(dir, `cli-${Math.random().toString(36).slice(2)}`);
    fs.writeFileSync(bin, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    return new ClaudeCli({ bin, model: 'm', timeoutS, token: 'tok' });
  };

  it('runs in an empty directory and reads the prompt from stdin', async () => {
    const r = await cli(`n=$(ls -A . "$HOME" | grep -vc ':$'); p=$(cat)
echo '${init()}'
echo '{"type":"result","structured_output":{"prompt":"'$p'","lines":"'$n'"}}'`).send(call);
    expect(r.data).toEqual({ prompt: 'p', lines: '1' }); // the blank line between two empty listings
  });

  it('kills a run that has other tools, or takes too long', async () => {
    const t0 = Date.now();
    await expect(cli(`echo '${init(['Bash'])}'\nexec sleep 20`).send(call)).rejects.toThrow(/Bash/);
    await expect(cli('exec sleep 20', 0.3).send(call)).rejects.toThrow(/timed out/);
    expect(Date.now() - t0).toBeLessThan(5000);
  });
});
