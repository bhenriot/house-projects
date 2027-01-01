import { beforeEach, expect, it } from 'vitest';
import { makeApp, type TestApp } from './helpers.js';

let t: TestApp;
let roof: number;
const say = (author: string, text: string, project = roof) => t.send('POST', `/api/projects/${project}/comments`, { author, text });
const comments = async () => (await t.project(roof)).comments;
const read = (person: string, last: number) => t.send('POST', `/api/projects/${roof}/read`, { person, last });

beforeEach(async () => {
  t = await makeApp();
  roof = await t.add({ title: 'Roof' });
});

it('keeps them oldest first, with who and when', async () => {
  expect((await say('boris', ' The beams are dry. \n')).statusCode).toBe(200);
  await say('mui', 'Wood fibre?');
  const list = await comments();
  expect(list.map((c) => [c.author, c.text, c.edited])).toEqual([['boris', 'The beams are dry.', false], ['mui', 'Wood fibre?', false]]);
  expect(Math.abs(Date.now() - Date.parse(list[0]!.at))).toBeLessThan(5000);
});

it('refuses empty ones, other people and projects that are gone', async () => {
  expect((await say('boris', '  ')).statusCode).toBe(400);
  expect((await say('claude', 'hi')).statusCode).toBe(400);
  expect((await say('boris', 'hi', 99)).statusCode).toBe(404);
});

it('lets only the author edit, delete and undo', async () => {
  await say('boris', 'one');
  const url = `/api/comments/${(await comments())[0]!.id}`;
  for (const [method, path, body] of [['PATCH', url, { author: 'mui', text: 'x' }], ['DELETE', url, { author: 'mui' }]] as const)
    expect((await t.send(method, path, body)).statusCode).toBe(403);
  await t.send('PATCH', url, { author: 'boris', text: 'one' });
  expect((await comments())[0]!.edited).toBe(false); // nothing changed
  await t.send('PATCH', url, { author: 'boris', text: 'two' });
  expect((await comments())[0]).toMatchObject({ text: 'two', edited: true });
  await t.send('DELETE', url, { author: 'boris' });
  expect(await comments()).toEqual([]);
  expect((await t.send('POST', `${url}/restore`, { author: 'mui' })).statusCode).toBe(403);
  await t.send('POST', `${url}/restore`, { author: 'boris' });
  expect(await comments()).toHaveLength(1);
});

it('remembers per person what was read, and never goes back', async () => {
  await say('boris', 'one');
  await say('boris', 'two');
  const [one, two] = (await comments()).map((c) => c.id) as [number, number];
  await read('mui', two);
  await read('mui', one);
  expect((await t.project(roof)).read).toEqual({ boris: 0, mui: two });
  await read('mui', 9999); // can't mark what isn't there yet
  await say('boris', 'three');
  expect((await t.project(roof)).read.mui).toBe(two);
});
