// About the house, corrected guesses, Re-estimate. With a fake Claude.
import { dealtWith, factsIn, inShort, isRough, QUESTIONS, type Board, type Project } from '@house/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { ClaudeCall, RunStats } from '../src/ai/claude.js';
import { scrub } from '../src/ai/estimate.js';
import { Worker } from '../src/ai/worker.js';
import { loadConfig } from '../src/config.js';
import { type DB, migrate, openDb } from '../src/db/index.js';

const stats: RunStats = { durationMs: 1, turns: 1, searches: [], models: {}, listPriceUsd: 0, limits: [], tools: [], apiKeySource: null };
const url = 'https://prix.example/a';
const estimate = (diy: number | null, contractor: number | null, assumptions = [['Roof area', '80', 'm²', 'house'], ['Insulation', 'glass wool', null, 'project']] as (string | null)[][], sources = [{ title: 'Prices', url }]) => ({
  description: 'Insulate the attic.',
  steps: ['Measure'],
  diy: { eur: diy, note: 'diy sum' },
  contractor: { eur: contractor, note: 'contractor sum' },
  assumptions: assumptions.map(([label, value, unit, about]) => ({ label, value, unit, about })),
  sources,
});

let db: DB;
let worker: Worker;
let app: Awaited<ReturnType<typeof buildApp>>;
let next: unknown;
let sent: ReturnType<typeof JSON.parse>[];
let during: () => Promise<unknown>;

const send = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT', path: string, payload?: object) => {
  const res = await app.inject({ method, url: `/api${path}`, ...(payload && { payload }) });
  return { status: res.statusCode, ...(res.json() as { board: Board }) };
};
const ok = async (...args: Parameters<typeof send>) => {
  const r = await send(...args);
  expect(r.status).toBeLessThan(300);
  return r;
};
const board = async () => (await app.inject('/api/projects')).json() as Board;
const project = async (id = 1) => (await board()).projects.find((p) => p.id === id) as Project;
const guesses = async (id = 1) => (await project(id)).basis!.guesses.map((g) => [g.label, g.value, g.fromYou, g.costsUse]);
const add = async (fields: object = {}) => {
  await ok('POST', '/projects', { title: 'Roof', ...fields });
  await worker.idle();
};
const again = async (answer: unknown, id = 1) => {
  next = answer;
  await ok('POST', `/projects/${id}/reestimate`);
  await worker.idle();
};
const answer = (key: string, picks: string[][], words = '', skipped = false) => send('PUT', `/house/answers/${key}`, { picks, words, skipped });

beforeEach(async () => {
  db = openDb(':memory:');
  migrate(db);
  sent = [];
  next = estimate(1234, 5001);
  during = async () => {};
  worker = new Worker(db, {
    async send(call: ClaudeCall) {
      sent.push(JSON.parse(call.prompt));
      await during();
      return { data: next, hits: [{ title: 'Prices', url }], stats };
    },
  });
  app = await buildApp(loadConfig({ LOG_LEVEL: 'silent', CLAUDE_BIN: 'true', WEB_DIST: '/nonexistent', DATA_DIR: '/nonexistent' }), db, undefined, worker);
});
afterEach(() => worker.stop());

describe('the questions', () => {
  it('there are 11, with the space under the roof tenth and what you do yourselves last', () => {
    expect(QUESTIONS).toHaveLength(11);
    expect(QUESTIONS.slice(-2).map((q) => q.key)).toEqual(['attic', 'skills']);
    expect(new Set(QUESTIONS.flatMap((q) => q.parts.map((p) => p.fact))).size).toBe(QUESTIONS.flatMap((q) => q.parts).length);
  });

  it('in short, and for Claude', () => {
    const q = (key: string) => QUESTIONS.find((x) => x.key === key)!;
    expect(inShort(q('size'), { picks: [['140'], ['3']] })).toBe('140 m², 3 floors');
    expect(inShort(q('size'), { picks: [[], ['1']] })).toBe('1 floor');
    expect(inShort(q('roof'), { picks: [['Tiles'], ['95'], ['Some']] })).toBe('Tiles, 95 m², some');
    expect(factsIn(q('roof'), { picks: [['Not sure'], ['95'], []], words: 'Old wool' })).toEqual([
      { label: 'Roof area', value: '95', unit: 'm²' },
      { label: 'Roof, in the owners’ words', value: 'Old wool', unit: null },
    ]);
    expect(factsIn(q('protected'), { picks: [['Don’t know']], words: '' })).toEqual([]);
  });

  it('are saved, changed and skipped; "rough" until all are dealt with', async () => {
    await answer('size', [['140'], ['3']], 'The cellar is extra');
    await answer('walls', [['Stone', 'Brick']]);
    await answer('year', [], '', true);
    await answer('type', [[], []], ' '); // Next with nothing filled in
    let { house } = await board();
    expect(house.answers).toMatchObject({
      size: { picks: [['140'], ['3']], words: 'The cellar is extra', skipped: false },
      walls: { picks: [['Stone', 'Brick']] },
      year: { skipped: true },
      type: { skipped: true },
    });
    await answer('size', [], '', true); // skipping keeps an earlier answer
    await answer('year', [['Before 1850']]);
    ({ house } = await board());
    expect(house.answers.size!.picks).toEqual([['140'], ['3']]);
    expect(house.answers.year).toEqual({ picks: [['Before 1850']], words: '', skipped: false });
    expect(isRough(house)).toBe(true);
    for (const q of QUESTIONS) if (!dealtWith(house.answers[q.key])) await answer(q.key, [], '', true);
    expect(isRough((await board()).house)).toBe(false);
  });

  it('refuses what isn’t an answer', async () => {
    expect((await answer('nope', [])).status).toBe(404);
    expect((await answer('year', [['1900']])).status).toBe(400);
    expect((await answer('year', [['Before 1850', 'After 1970']])).status).toBe(400);
    expect((await answer('size', [['lots']])).status).toBe(400);
    expect((await answer('year', [['Before 1850'], ['x']])).status).toBe(400);
  });

  it('go to Claude with the next estimate', async () => {
    await answer('size', [['140'], ['3']], 'Ask Boris at 12 rue Neuve');
    await answer('protected', [['Don’t know']]);
    await add();
    expect(sent[0].facts_about_the_house).toEqual(['Living area: 140 m²', 'Number of floors: 3', 'Living area, in the owners’ words: Ask the owner at [address]']);
  });
});

describe('corrected guesses', () => {
  it('about the house: kept under its own name, and used for the next project', async () => {
    await add();
    expect(await guesses()).toEqual([['Roof area', '80', false, null], ['Insulation', 'glass wool', false, null]]);
    await ok('POST', '/projects/1/guess', { label: 'Roof area', value: '95 m²' });
    expect((await board()).house.facts).toMatchObject([{ label: 'Roof area', value: '95', unit: 'm²' }]);
    expect(await guesses()).toEqual([['Roof area', '95', true, '80 m²'], ['Insulation', 'glass wool', false, null]]);
    expect((await project()).diyEur).toBe(1300); // nothing recalculates by itself
    expect(sent).toHaveLength(1);

    next = estimate(2000, 6000, [['Gutter length', '20', 'm', 'house']]);
    await add({ title: 'Paint the roof' });
    expect(sent[1].facts_about_the_house).toEqual(['Roof area: 95 m²']);
    expect(await guesses(2)).toEqual([['Gutter length', '20', false, null]]);
  });

  it('about one project: stays there', async () => {
    await add();
    await ok('POST', '/projects/1/guess', { label: 'Insulation', value: 'wood fibre' });
    expect((await board()).house.facts).toEqual([]);
    expect((await guesses())[0]).toEqual(['Insulation', 'wood fibre', true, 'glass wool']);
    await add({ title: 'Other' });
    expect(sent[1].facts_about_this_project).toEqual([]);
    await again(estimate(1500, 6000));
    expect(sent[2].facts_about_this_project).toEqual(['Insulation: wood fibre']);
  });

  it('only what Claude guessed can be corrected', async () => {
    await add();
    expect((await send('POST', '/projects/1/guess', { label: 'Bribe', value: '1' })).status).toBe(404);
    expect((await send('POST', '/projects/1/guess', { label: 'Roof area', value: ' ' })).status).toBe(400);
  });

  it('the same thing from a question and a correction: the last one counts', async () => {
    await add();
    await ok('POST', '/projects/1/guess', { label: 'Roof area', value: '95' });
    db.exec("UPDATE house_facts SET updated_at = '2026-01-01 00:00:00'");
    await answer('roof', [[], ['110'], []]);
    expect((await guesses())[0]).toEqual(['Roof area', '110', true, '80 m²']);
    await again(estimate(1500, 6000));
    expect(sent[1].facts_about_the_house).toEqual(['Roof area: 110 m²']);
  });

  it('learned facts can be changed, removed and brought back', async () => {
    await add();
    await ok('POST', '/projects/1/guess', { label: 'Roof area', value: '95' });
    const id = (await board()).house.facts[0]!.id;
    await ok('PATCH', `/house/facts/${id}`, { value: '100 m²' });
    expect((await board()).house.facts[0]!.value).toBe('100');
    await ok('DELETE', `/house/facts/${id}`);
    expect((await board()).house.facts).toEqual([]);
    expect((await guesses())[0]).toEqual(['Roof area', '80', false, null]);
    await ok('POST', `/house/facts/${id}/restore`);
    expect((await guesses())[0]).toEqual(['Roof area', '100', true, '80 m²']);
    await ok('DELETE', `/house/facts/${id}`);
    await ok('POST', '/projects/1/guess', { label: 'Roof area', value: '120' });
    await ok('POST', `/house/facts/${id}/restore`); // the newer one stays
    expect((await board()).house.facts.map((f) => f.value)).toEqual(['120']);
  });
});

describe('Re-estimate', () => {
  it('sends the last estimate, replaces Claude’s costs, leaves the text', async () => {
    await add();
    await ok('PATCH', '/projects/1', { description: 'Mine' });
    await ok('POST', '/projects/1/guess', { label: 'Roof area', value: '95' });
    await again({ ...estimate(1501, 6001, [['Insulation', 'glass wool', null, 'project']], []), description: 'Other', steps: ['Other'] });
    expect(sent[1].last_estimate).toEqual({ assumptions: ['Insulation: glass wool'], diy: { eur: 1234, note: 'diy sum' }, contractor: { eur: 5001, note: 'contractor sum' } });
    const p = await project();
    expect(p).toMatchObject({ description: 'Mine', diyEur: 1600, contractorEur: 6500, claude: null, basis: { diyOffer: null, contractorOffer: null, sources: [{ title: 'Prices', url }] } });
    expect(p.steps.map((s) => s.text)).toEqual(['Measure']);
    expect(await guesses()).toEqual([['Roof area', '95', true, null], ['Insulation', 'glass wool', false, null]]);
    await ok('POST', '/projects/1/guess', { label: 'Roof area', value: '100' }); // and again
    expect((await guesses())[0]).toEqual(['Roof area', '100', true, '95 m²']);
  });

  it('never replaces a typed cost: the new figure is beside it, to use or not', async () => {
    await add();
    await ok('PATCH', '/projects/1', { diyEur: 800, contractorEur: 8000 });
    await again(estimate(1501, 10_650));
    expect(await project()).toMatchObject({ diyEur: 800, diyBy: 'person', contractorEur: 8000, contractorBy: 'person', basis: { diyOffer: 1600, contractorOffer: 11_000 } });
    await ok('POST', '/projects/1/offer', { cost: 'contractor', use: true });
    await ok('POST', '/projects/1/offer', { cost: 'diy', use: false });
    expect(await project()).toMatchObject({ diyEur: 800, diyBy: 'person', contractorEur: 11_000, contractorBy: 'claude', basis: { diyOffer: null, contractorOffer: null } });
    expect((await send('POST', '/projects/1/offer', { cost: 'diy', use: true })).status).toBe(409);
  });

  it('a cost typed while Claude is busy wins too; a cleared one stays empty; typing another drops the offer', async () => {
    await add();
    await ok('PATCH', '/projects/1', { contractorEur: null });
    during = () => send('PATCH', '/projects/1', { diyEur: 700 });
    await again(estimate(1501, 6000));
    expect(await project()).toMatchObject({ diyEur: 700, diyBy: 'person', contractorEur: null, contractorBy: 'cleared', basis: { diyOffer: 1600, contractorOffer: null } });
    await ok('PATCH', '/projects/1', { diyEur: 750 });
    expect((await project()).basis!.diyOffer).toBeNull();
  });

  it('a correction made while Claude is busy still waits afterwards', async () => {
    await add();
    await ok('POST', '/projects/1/guess', { label: 'Roof area', value: '95' });
    during = () => send('POST', '/projects/1/guess', { label: 'Roof area', value: '120' });
    await again(estimate(1501, 6000));
    expect((await guesses())[0]).toEqual(['Roof area', '120', true, '95 m²']);
  });

  it('not without an estimate, when done, or twice at once', async () => {
    db.prepare("INSERT INTO projects (title, position) VALUES ('Old', 1)").run();
    expect((await send('POST', '/projects/1/reestimate')).status).toBe(409);
    await add();
    during = async () => expect((await send('POST', '/projects/2/reestimate')).status).toBe(409);
    await again(estimate(1, 2), 2);
    await ok('PATCH', '/projects/2', { status: 'done' });
    expect((await send('POST', '/projects/2/reestimate')).status).toBe(409);
  });

  it('"Fill in" for a description leaves the costs and what they’re based on alone', async () => {
    await add();
    await ok('POST', '/projects/1/guess', { label: 'Roof area', value: '95' });
    await ok('PATCH', '/projects/1', { description: '' });
    next = estimate(9999, 9999);
    await ok('POST', '/projects/1/fill');
    await worker.idle();
    expect(await project()).toMatchObject({ descriptionBy: 'claude', diyEur: 1300, contractorEur: 5500 });
    expect((await guesses())[0]).toEqual(['Roof area', '95', true, '80 m²']);

    // One cost filled with the correction, the other still without: not done yet.
    await ok('PATCH', '/projects/1', { diyEur: null });
    next = estimate(1501, 9999);
    await ok('POST', '/projects/1/fill');
    await worker.idle();
    expect(await project()).toMatchObject({ diyEur: 1600, contractorEur: 5500 });
    expect((await guesses())[0]).toEqual(['Roof area', '95', true, '80 m²']);
  });
});

it('street addresses stay here', () => {
  const addresses = ['12 rue Neuve', '3 bis, avenue de la Gare', '8 place du Marché', "1 chemin de l'Église", '14 Rue Victor Hugo', '5 bd Gambetta'];
  for (const a of addresses) expect(scrub(`At ${a}, upstairs`)).toBe('At [address], upstairs');
  for (const fine of ['2 m from the route', 'Lay 20 passage tiles', '3 cours', 'The street is 4 m wide', '12 rueful tiles']) expect(scrub(fine)).toBe(fine);
});
