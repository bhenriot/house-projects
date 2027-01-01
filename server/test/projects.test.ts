import { Board } from '@house/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { moved } from '../src/board/order.js';
import { makeApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeEach(async () => {
  t = await makeApp();
});

const three = async () => [await t.add({ title: 'A' }), await t.add({ title: 'B' }), await t.add({ title: 'C' })] as [number, number, number];

describe('create', () => {
  it('starts empty and needs only a title', async () => {
    expect((await t.board()).projects).toEqual([]);
    const res = await t.send('POST', '/api/projects', { title: '  Fix Kitchen drawers ' });
    expect(res.statusCode).toBe(201);
    const [project] = Board.parse(res.json().board).projects;
    expect(project).toMatchObject({
      id: res.json().id, title: 'Fix Kitchen drawers', number: 1, status: 'idea', owner: null, descriptionBy: 'empty', stepsBy: 'empty', diyBy: 'empty', pictures: [],
    });
  });

  it('refuses no title, and fields it does not know', async () => {
    for (const body of [{}, { title: '  ' }, { title: 'A', colour: 'red' }]) expect((await t.send('POST', '/api/projects', body)).statusCode).toBe(400);
    expect(await t.titles()).toEqual([]);
  });

  it('takes every detail at once, as written by a person', async () => {
    const id = await t.add({
      title: 'Roof', description: 'Hot in July', status: 'planned', owner: 'boris', helpers: { mui: true, contractor: true }, contractorLabel: 'Roofer',
      steps: ['Measure', 'Buy wool'], diyEur: 4000, targetDate: '2027-09-01', bestSeason: 'autumn',
    });
    expect(await t.project(id)).toMatchObject({
      description: 'Hot in July', descriptionBy: 'person', status: 'planned', owner: 'boris', helpers: ['mui', 'contractor'], contractorLabel: 'Roofer',
      stepsBy: 'person', diyEur: 4000, diyBy: 'person', contractorEur: null, contractorBy: 'empty', targetDate: '2027-09-01', bestSeason: 'autumn',
    });
    expect((await t.project(id)).steps.map((s) => s.text)).toEqual(['Measure', 'Buy wool']);
  });

  it('leaves details sent empty for Claude to fill', async () => {
    const id = await t.add({ title: 'A', description: '', diyEur: null, contractorEur: null });
    expect(await t.project(id)).toMatchObject({ descriptionBy: 'empty', diyBy: 'empty', contractorBy: 'empty' });
  });
});

describe('edit one field at a time', () => {
  it('touches only what was sent, so two people can edit different fields', async () => {
    const id = await t.add({ title: 'A' });
    await Promise.all([t.send('PATCH', `/api/projects/${id}`, { description: 'Boris' }), t.send('PATCH', `/api/projects/${id}`, { owner: 'mui' })]);
    expect(await t.project(id)).toMatchObject({ title: 'A', description: 'Boris', owner: 'mui' });
  });

  it('refuses an empty title, a bad date and a negative cost', async () => {
    const id = await t.add({ title: 'A' });
    for (const body of [{ title: ' ' }, { targetDate: '2027-02-30' }, { diyEur: -1 }, { status: 'later' }])
      expect((await t.send('PATCH', `/api/projects/${id}`, body)).statusCode).toBe(400);
    expect(await t.project(id)).toMatchObject({ title: 'A', targetDate: null, diyEur: null });
  });

  it('marks what a person types and what they clear, and nothing when the value is the same', async () => {
    const id = await t.add({ title: 'A' });
    t.db.exec("UPDATE projects SET description = 'Claude', description_by = 'claude', diy_eur = 80, diy_by = 'claude', contractor_eur = 300, contractor_by = 'claude'");
    await t.send('PATCH', `/api/projects/${id}`, { description: 'Claude', diyEur: 80, contractorEur: 250 });
    expect(await t.project(id)).toMatchObject({ descriptionBy: 'claude', diyBy: 'claude', contractorBy: 'person', contractorEur: 250 });
    await t.send('PATCH', `/api/projects/${id}`, { description: '', diyEur: null });
    expect(await t.project(id)).toMatchObject({ description: null, descriptionBy: 'cleared', diyEur: null, diyBy: 'cleared' });
  });

  it('keeps the contractor’s name when the contractor is no longer involved', async () => {
    const id = await t.add({ title: 'A', helpers: { contractor: true }, contractorLabel: 'Roofer' });
    await t.send('PATCH', `/api/projects/${id}`, { helpers: { contractor: false, mui: true } });
    expect(await t.project(id)).toMatchObject({ helpers: ['mui'], contractorLabel: 'Roofer' });
    await t.send('PATCH', `/api/projects/${id}`, { contractorLabel: '' });
    expect(await t.project(id)).toMatchObject({ helpers: ['mui'], contractorLabel: null });
  });

  it('answers 404 for a project that is not there', async () => {
    for (const url of ['/api/projects/99', '/api/projects/99/move']) expect((await t.send(url.endsWith('move') ? 'POST' : 'PATCH', url, url.endsWith('move') ? { number: 1 } : { title: 'x' })).statusCode).toBe(404);
    expect((await t.send('DELETE', '/api/projects/99')).statusCode).toBe(404);
    expect((await t.send('POST', '/api/projects/99/restore')).statusCode).toBe(404);
    expect((await t.send('DELETE', '/api/projects/abc')).statusCode).toBe(400);
  });
});

describe('order', () => {
  it('puts new projects last, and moves to any place', async () => {
    const [, , c] = await three();
    const move = (number: number) => t.send('POST', `/api/projects/${c}/move`, { number });
    await move(1);
    expect(await t.titles()).toEqual(['C', 'A', 'B']);
    await move(2);
    expect(await t.titles()).toEqual(['A', 'C', 'B']);
    await move(99);
    expect(await t.titles()).toEqual(['A', 'B', 'C']);
    expect((await move(0)).statusCode).toBe(400);
    expect((await t.board()).projects.map((p) => p.number)).toEqual([1, 2, 3]);
  });

  it('puts a deleted project back in its place, also after others moved', async () => {
    const [a, b, c] = await three();
    await t.send('DELETE', `/api/projects/${b}`);
    expect(await t.titles()).toEqual(['A', 'C']);
    expect((await t.send('PATCH', `/api/projects/${b}`, { title: 'x' })).statusCode).toBe(404);
    await t.send('POST', `/api/projects/${b}/restore`);
    expect(await t.titles()).toEqual(['A', 'B', 'C']);

    await t.send('DELETE', `/api/projects/${a}`);
    await t.send('POST', `/api/projects/${c}/move`, { number: 1 });
    await t.send('POST', `/api/projects/${a}/restore`);
    expect(await t.titles()).toEqual(['A', 'C', 'B']);
  });

  it('takes done projects out of the numbers, and brings them back last, or in place when undone', async () => {
    const [a, b] = await three();
    await t.send('PATCH', `/api/projects/${a}`, { status: 'done' });
    expect((await t.board()).projects.map((p) => [p.title, p.number])).toEqual([['B', 1], ['C', 2], ['A', null]]);
    expect((await t.send('POST', `/api/projects/${a}/move`, { number: 1 })).statusCode).toBe(409);
    await t.send('PATCH', `/api/projects/${a}`, { status: 'idea', keepPlace: true });
    expect(await t.titles()).toEqual(['A', 'B', 'C']);
    await t.send('PATCH', `/api/projects/${b}`, { status: 'done' });
    await t.send('PATCH', `/api/projects/${b}`, { status: 'doing' });
    expect(await t.titles()).toEqual(['A', 'C', 'B']);
  });

  it('survives many moves, deletes and undos at once', async () => {
    const ids = await Promise.all(Array.from({ length: 12 }, (_, i) => t.add({ title: `P${i}` })));
    await Promise.all(
      Array.from({ length: 300 }, (_, i) => {
        const id = ids[(i * 7) % 12];
        if (i % 11 === 0) return t.send('DELETE', `/api/projects/${id}`);
        if (i % 11 === 1) return t.send('POST', `/api/projects/${id}/restore`);
        return t.send('POST', `/api/projects/${id}/move`, { number: ((i * 5) % 12) + 1 });
      }),
    );
    for (const id of ids) await t.send('POST', `/api/projects/${id}/restore`);
    const { projects } = await t.board();
    expect(projects.map((p) => p.id).sort((x, y) => x - y)).toEqual([...ids].sort((x, y) => x - y));
    expect(projects.map((p) => p.number)).toEqual(ids.map((_, i) => i + 1));
  });
});

it('moves among visible rows without losing hidden ones', () => {
  const rows = [1, -2, 3, -4, 5].map((n) => ({ id: Math.abs(n), visible: n > 0 }));
  expect(moved(rows, 5, 1)).toEqual([5, 1, 2, 3, 4]);
  expect(moved(rows, 1, 3)).toEqual([2, 3, 4, 5, 1]);
  expect(moved(rows, 1, 2)).toEqual([2, 3, 1, 4, 5]);
  expect(moved(rows, 3, 2)).toEqual([1, 2, 3, 4, 5]);
  expect(moved(rows, 42, 1)).toEqual([1, 2, 3, 4, 5]);
});

it('numbers every answer, so an old one can be recognised', async () => {
  const before = (await t.board()).rev;
  await t.add({ title: 'A' });
  expect((await t.board()).rev).toBeGreaterThan(before);
});

it('refuses changes sent by another website', async () => {
  const res = await t.app.inject({ method: 'POST', url: '/api/projects', payload: { title: 'A' }, headers: { 'sec-fetch-site': 'cross-site' } });
  expect(res.statusCode).toBe(403);
});
