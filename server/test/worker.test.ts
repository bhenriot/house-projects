// Claude's work on projects, with a fake Claude. Nothing here calls the real one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { type ClaudeCall, ClaudeLimitError, type ClaudeReply, type RunStats } from '../src/ai/claude.js';
import { roundUp } from '../src/ai/estimate.js';
import { Worker } from '../src/ai/worker.js';
import { loadConfig } from '../src/config.js';
import { type DB, migrate, openDb } from '../src/db/index.js';
import type { Board, Project } from '@house/shared';

const stats: RunStats = { durationMs: 1, turns: 1, searches: [], models: {}, listPriceUsd: 0, limits: [], tools: [], apiKeySource: null };
const good = {
  description: 'Insulate the attic.',
  steps: ['Measure', 'Lay the wool'],
  diy: { eur: 1234, note: '80 m² x €15' },
  contractor: { eur: 5001, note: '80 m² x €62' },
  assumptions: [{ label: 'Roof area', value: '80', unit: 'm²', about: 'house' }],
  sources: [],
};

let db: DB;
let worker: Worker;
let app: Awaited<ReturnType<typeof buildApp>>;
/** What Claude does on each call; the last one repeats. */
let answers: (() => unknown)[];
let calls: ClaudeCall[];
/** When set, Claude takes until it's resolved. */
let busy: Promise<void> | null;

const send = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) => {
  const res = await app.inject({ method, url, ...(payload && { payload }) });
  return { status: res.statusCode, ...(res.json() as { id: number; board: Board }) };
};
const project = async (id = 1) => ((await app.inject('/api/projects')).json() as Board).projects.find((p) => p.id === id) as Project;
const add = async (fields: object = {}) => (await send('POST', '/api/projects', { title: 'Roof', ...fields })).id;
const jobs = () => db.prepare('SELECT status, attempts, waits, run_after FROM jobs ORDER BY id').all() as { status: string; attempts: number; waits: number; run_after: string | null }[];
const overdue = () => db.prepare("UPDATE jobs SET run_after = datetime('now', '-1 second') WHERE run_after IS NOT NULL").run();
const again = async () => {
  overdue();
  worker.kick();
  await worker.idle();
};
const limit = () => {
  throw new ClaudeLimitError('limit reached', new Date(Date.now() + 3 * 3600_000));
};
const fail = () => {
  throw new Error('no answer');
};

function makeWorker() {
  return new Worker(db, {
    async send(call): Promise<ClaudeReply> {
      calls.push(call);
      const answer = answers[Math.min(calls.length, answers.length) - 1]!;
      await busy;
      return { data: answer(), hits: [], stats };
    },
  });
}

beforeEach(async () => {
  db = openDb(':memory:');
  migrate(db);
  answers = [() => good];
  calls = [];
  busy = null;
  worker = makeWorker();
  app = await buildApp(loadConfig({ LOG_LEVEL: 'silent', CLAUDE_BIN: 'true', WEB_DIST: '/nonexistent', DATA_DIR: '/nonexistent' }), db, undefined, worker);
});
afterEach(() => worker.stop());

describe('filling in', () => {
  it('a new project with only a title gets everything, rounded up', async () => {
    let done = () => {};
    busy = new Promise((r) => (done = r));
    await add();
    expect(await project()).toMatchObject({ description: null, claude: { kind: 'fill', state: 'working' } });
    done();
    await worker.idle();
    const p = await project();
    expect(p).toMatchObject({ description: 'Insulate the attic.', descriptionBy: 'claude', stepsBy: 'claude', diyEur: 1300, diyBy: 'claude', contractorEur: 5500, contractorBy: 'claude', claude: null });
    expect(p.steps.map((s) => s.text)).toEqual(['Measure', 'Lay the wool']);
    expect(db.prepare('SELECT diy_eur, contractor_eur, kind FROM estimates').get()).toEqual({ diy_eur: 1234, contractor_eur: 5001, kind: 'fill' }); // as Claude said
  });

  it('leaves alone what was given, and sends it along', async () => {
    await add({ description: 'Only the attic floor', steps: ['Clear it out'], contractorEur: 7777 });
    await worker.idle();
    const p = await project();
    expect(p).toMatchObject({ description: 'Only the attic floor', descriptionBy: 'person', stepsBy: 'person', contractorEur: 7777, contractorBy: 'person', diyEur: 1300, diyBy: 'claude' });
    expect(p.steps.map((s) => s.text)).toEqual(['Clear it out']);
    expect(JSON.parse(calls[0]!.prompt)).toMatchObject({ description: 'Only the attic floor', steps_the_owners_wrote: ['Clear it out'] });
  });

  it('doesn’t call Claude when nothing is empty, or the project is done already', async () => {
    await add({ description: 'x', steps: ['y'], diyEur: 1, contractorEur: 2 });
    await add({ status: 'done' });
    await worker.idle();
    expect(calls).toHaveLength(0);
    expect(jobs()).toEqual([]);
  });

  it('never touches what a person typed or cleared while Claude was busy', async () => {
    let done = () => {};
    busy = new Promise((r) => (done = r));
    await add();
    await send('PATCH', '/api/projects/1', { description: 'Mine', diyEur: 50 });
    await send('PATCH', '/api/projects/1', { contractorEur: 10 });
    await send('PATCH', '/api/projects/1', { contractorEur: null });
    await send('POST', '/api/projects/1/steps', { text: 'My step' });
    done();
    await worker.idle();
    const p = await project();
    expect(p).toMatchObject({ description: 'Mine', descriptionBy: 'person', diyEur: 50, diyBy: 'person', contractorEur: null, contractorBy: 'cleared', stepsBy: 'person', claude: null });
    expect(p.steps.map((s) => s.text)).toEqual(['My step']);
  });

  it('doesn’t bring steps back that were typed and removed while it was busy', async () => {
    let done = () => {};
    busy = new Promise((r) => (done = r));
    await add();
    const { board } = await send('POST', '/api/projects/1/steps', { text: 'My step' });
    await send('DELETE', `/api/steps/${board.projects[0]!.steps[0]!.id}`);
    done();
    await worker.idle();
    expect(await project()).toMatchObject({ steps: [], stepsBy: 'cleared' });
  });

  it('a cleared suggestion stays empty until someone asks', async () => {
    await add();
    await worker.idle();
    await send('PATCH', '/api/projects/1', { description: '', diyEur: null });
    await send('PATCH', '/api/projects/1', { title: 'Roof again' });
    worker.kick();
    await worker.idle();
    expect(calls).toHaveLength(1);
    expect(await project()).toMatchObject({ description: null, diyEur: null, claude: null });
    await send('POST', '/api/projects/1/fill');
    await worker.idle();
    expect(calls).toHaveLength(2);
    expect(await project()).toMatchObject({ descriptionBy: 'claude', diyEur: 1300 });
  });

  it('asking on a project of before Claude fills only what’s empty; nothing starts by itself', async () => {
    db.prepare("INSERT INTO projects (title, position, diy_eur, diy_by) VALUES ('Old', 1, 99, 'person')").run();
    worker.start();
    await send('PATCH', '/api/projects/1', { title: 'Old one' });
    await worker.idle();
    expect(calls).toHaveLength(0);
    expect((await project()).claude).toBeNull();
    await send('POST', '/api/projects/1/fill');
    await worker.idle();
    expect(await project()).toMatchObject({ diyEur: 99, diyBy: 'person', contractorEur: 5500, descriptionBy: 'claude' });
  });

  it('no cost when Claude says it isn’t realistic', async () => {
    answers = [() => ({ ...good, diy: { eur: null, note: 'Structural work' } })];
    await add();
    await worker.idle();
    expect(await project()).toMatchObject({ diyEur: null, diyBy: 'claude', contractorEur: 5500 });
  });

  it('does one at a time, in order', async () => {
    let now = 0;
    let most = 0;
    answers = [() => (most = Math.max(most, now), now--, good)];
    busy = new Promise((r) => setTimeout(r, 5));
    const send0 = worker['claude'].send.bind(worker['claude']);
    worker['claude'].send = (c) => (now++, send0(c));
    await Promise.all([add({ title: 'A' }), add({ title: 'B' }), add({ title: 'C' })]);
    await worker.idle();
    expect(most).toBe(1);
    expect(calls.map((c) => JSON.parse(c.prompt).project)).toEqual(['A', 'B', 'C']);
  });
});

describe('when it doesn’t work', () => {
  it('a limit: everything waits until it’s over, without counting as failures', async () => {
    answers = [limit, limit, () => good];
    await add();
    await add({ title: 'Second' });
    await worker.idle();
    expect(calls).toHaveLength(1);
    expect((await project(1)).claude).toEqual({ kind: 'fill', state: 'limit', again: true });
    expect((await project(2)).claude).toEqual({ kind: 'fill', state: 'limit', again: true });
    expect(jobs()).toMatchObject([{ status: 'waiting', attempts: 0, waits: 1 }, { status: 'queued', attempts: 0 }]);
    const hours = (Date.parse(`${jobs()[0]!.run_after!.replace(' ', 'T')}Z`) - Date.now()) / 3600_000;
    expect(hours).toBeGreaterThan(2.9);
    expect(hours).toBeLessThan(3.1);
    await again();
    expect(calls).toHaveLength(2);
    await again();
    expect(calls).toHaveLength(4);
    expect([(await project(1)).claude, (await project(2)).claude]).toEqual([null, null]);
  });

  it('"Try now" goes ahead of the wait', async () => {
    answers = [limit, () => good];
    await add();
    await add({ title: 'Second' });
    await worker.idle();
    await send('POST', '/api/projects/2/retry');
    await worker.idle();
    expect((await project(2)).diyEur).toBe(1300);
    expect((await project(1)).diyEur).toBe(1300);
  });

  it('a failure: three tries, then it stops until someone asks', async () => {
    answers = [fail];
    await add();
    await worker.idle();
    expect((await project()).claude).toEqual({ kind: 'fill', state: 'failed', again: true });
    worker.kick();
    await worker.idle();
    expect(calls).toHaveLength(1); // not before its time
    for (let i = 0; i < 5; i++) await again();
    expect(calls).toHaveLength(3);
    expect((await project()).claude).toEqual({ kind: 'fill', state: 'failed', again: false });
    answers = [() => good];
    await send('POST', '/api/projects/1/retry');
    await worker.idle();
    expect(await project()).toMatchObject({ claude: null, diyEur: 1300 });
  });

  it('an endless limit stops too', async () => {
    answers = [limit];
    await add();
    for (let i = 0; i < 30; i++) await again();
    expect(calls).toHaveLength(21);
    expect((await project()).claude).toMatchObject({ state: 'failed', again: false });
  });

  it('a failure stops showing once people filled in the rest', async () => {
    answers = [fail];
    await add({ description: 'x', steps: ['y'], diyEur: 1 });
    await worker.idle();
    expect((await project()).claude).not.toBeNull();
    await send('PATCH', '/api/projects/1', { contractorEur: 2 });
    expect((await project()).claude).toBeNull();
  });

  it('goes on after a restart, but not forever', async () => {
    db.prepare("INSERT INTO projects (title, position) VALUES ('A', 1), ('B', 2)").run();
    db.prepare("INSERT INTO jobs (project_id, kind, status, attempts) VALUES (1, 'fill', 'running', 1), (2, 'fill', 'running', 3)").run();
    worker.start();
    await worker.idle();
    expect(jobs().map((j) => j.status)).toEqual(['done', 'failed']);
  });

  it('a deleted project waits for the undo', async () => {
    answers = [limit, () => good];
    await add();
    await worker.idle();
    await send('DELETE', '/api/projects/1');
    await again();
    expect(calls).toHaveLength(1);
    await send('POST', '/api/projects/1/restore');
    await worker.idle();
    expect((await project()).diyEur).toBe(1300);
  });

  it('without a token nothing starts by itself, and asking says "later"', async () => {
    app = await buildApp(loadConfig({ LOG_LEVEL: 'silent', WEB_DIST: '/nonexistent', DATA_DIR: '/nonexistent' }), db);
    await add();
    expect((await project()).claude).toBeNull();
    await send('POST', '/api/projects/1/fill');
    expect((await project()).claude).toMatchObject({ state: 'failed', again: false });
  });
});

it('rounds up, and a rounded figure stays put', () => {
  expect([1, 68, 490, 491, 501, 4901, 5001, 19_501, 20_001, 23_000].map(roundUp)).toEqual([10, 70, 490, 500, 600, 5000, 5500, 20_000, 21_000, 23_000]);
  for (let n = 1; n < 60_000; n += 7) expect(roundUp(roundUp(n))).toBe(roundUp(n));
  vi.restoreAllMocks();
});
