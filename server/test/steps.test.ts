import { beforeEach, expect, it } from 'vitest';
import { makeApp, type TestApp } from './helpers.js';

let t: TestApp;
let id: number;
beforeEach(async () => {
  t = await makeApp();
  id = await t.add({ title: 'Roof', steps: ['A', 'B', 'C'] });
});
const steps = async () => (await t.project(id)).steps;
const texts = async () => (await steps()).map((s) => s.text);
const byClaude = () => t.db.exec("UPDATE projects SET steps_by = 'empty'; UPDATE projects SET steps_by = 'claude'; UPDATE steps SET written_by = 'claude'");
const by = async () => (await t.project(id)).stepsBy;

it('adds, edits and ticks a step', async () => {
  await t.send('POST', `/api/projects/${id}/steps`, { text: ' D ' });
  expect(await texts()).toEqual(['A', 'B', 'C', 'D']);
  const [a] = await steps();
  await t.send('PATCH', `/api/steps/${a!.id}`, { text: 'A2' });
  await t.send('PATCH', `/api/steps/${a!.id}`, { done: true });
  await t.send('PATCH', `/api/steps/${a!.id}`, { person: 'contractor', dueDate: '2027-01-15' });
  expect((await steps())[0]).toEqual({ id: a!.id, text: 'A2', done: true, person: 'contractor', dueDate: '2027-01-15' });
  await t.send('PATCH', `/api/steps/${a!.id}`, { person: null, dueDate: null });
  expect((await steps())[0]).toMatchObject({ text: 'A2', done: true, person: null, dueDate: null });
  for (const body of [{ text: '' }, { person: 'eve' }, { dueDate: 'soon' }, { id: 9 }]) expect((await t.send('PATCH', `/api/steps/${a!.id}`, body)).statusCode).toBe(400);
  expect((await t.send('POST', `/api/projects/${id}/steps`, { text: '  ' })).statusCode).toBe(400);
  expect((await t.send('POST', '/api/projects/99/steps', { text: 'x' })).statusCode).toBe(404);
});

it('moves a step, and puts a deleted one back in its place', async () => {
  const [a, b] = await steps();
  await t.send('POST', `/api/steps/${a!.id}/move`, { number: 3 });
  expect(await texts()).toEqual(['B', 'C', 'A']);
  await t.send('DELETE', `/api/steps/${b!.id}`);
  expect(await texts()).toEqual(['C', 'A']);
  expect((await t.send('POST', `/api/steps/${b!.id}/move`, { number: 1 })).statusCode).toBe(404);
  await t.send('POST', `/api/steps/${b!.id}/restore`);
  expect(await texts()).toEqual(['B', 'C', 'A']);
});

it('keeps every step once when two people move them at the same time', async () => {
  const all = await steps();
  await Promise.all(Array.from({ length: 60 }, (_, i) => t.send('POST', `/api/steps/${all[i % 3]!.id}/move`, { number: ((i * 2) % 3) + 1 })));
  expect((await texts()).sort()).toEqual(['A', 'B', 'C']);
  expect(t.db.prepare('SELECT position FROM steps ORDER BY position').pluck().all()).toEqual([1, 2, 3]);
});

it('makes Claude’s steps a person’s when edited, moved, added to or removed, but not when ticked', async () => {
  const [a, b] = await steps();
  byClaude();
  await t.send('PATCH', `/api/steps/${a!.id}`, { done: true, text: 'A' });
  expect(await by()).toBe('claude');
  for (const change of [
    () => t.send('PATCH', `/api/steps/${a!.id}`, { text: `A${Math.random()}` }),
    () => t.send('PATCH', `/api/steps/${a!.id}`, { person: 'mui' }),
    () => t.send('POST', `/api/steps/${a!.id}/move`, { number: 2 }),
    () => t.send('POST', `/api/projects/${id}/steps`, { text: 'D' }),
    () => t.send('DELETE', `/api/steps/${b!.id}`),
  ]) {
    byClaude();
    await change();
    expect(await by()).toBe('person');
  }
});

it('remembers that a person removed them all', async () => {
  const all = await steps();
  for (const s of all) await t.send('DELETE', `/api/steps/${s.id}`);
  expect(await by()).toBe('cleared');
  await t.send('POST', `/api/steps/${all[0]!.id}/restore`);
  expect(await by()).toBe('person');
});

it('leaves the steps of a deleted project alone', async () => {
  const [a] = await steps();
  await t.send('DELETE', `/api/projects/${id}`);
  expect((await t.send('PATCH', `/api/steps/${a!.id}`, { done: true })).statusCode).toBe(404);
});
