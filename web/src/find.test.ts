import type { Project } from '@house/shared';
import { expect, it } from 'vitest';
import { ALL, hitIn, offBecause, search } from './find';

const project = (id: number, title: string, more: Partial<Project> = {}) =>
  ({ id, number: id, title, status: 'idea', owner: null, description: null, steps: [], comments: [], diyEur: null, contractorEur: null, ...more }) as unknown as Project;
const step = (text: string) => ({ id: 1, text, done: false, person: null, dueDate: null });

const roof = project(1, 'Roof', { status: 'planned', owner: 'boris', diyEur: 4000, contractorEur: 9000, steps: [step('Clear out'), step('Check the beams for damp and woodworm before anything else is done')] });
const door = project(2, 'Réparer la porte', { contractorEur: 300, description: 'Wood or glass' });
const fig = project(3, 'Fig tree', { owner: 'mui', comments: [{ id: 1, author: 'mui', text: 'Near the\nwood pile', at: '', edited: false }] });
const all = [roof, door, fig];
const titles = (find: object) => search(all, { ...ALL, ...find }).map((x) => x.project.title);

it('looks in titles, descriptions, steps and comments, whatever the capitals and accents', () => {
  expect(titles({ q: 'WOOD' })).toEqual(['Roof', 'Réparer la porte', 'Fig tree']);
  expect(titles({ q: ' reparer ' })).toEqual(['Réparer la porte']);
  expect(titles({ q: 'the wood' })).toEqual(['Fig tree']);
  expect(titles({ q: 'plumber' })).toEqual([]);
});

it('shows where it was found, except in the title', () => {
  expect(hitIn(roof, 'roof')).toBeNull();
  expect(hitIn(roof, 'wood')).toEqual({ field: 'Step', before: '…beams for damp and ', match: 'wood', after: 'worm before anything else…' });
  expect(hitIn(door, 'wood')).toEqual({ field: 'Description', before: '', match: 'Wood', after: ' or glass' });
});

it('shows the projects of the owners that are ticked', () => {
  expect(titles({ owners: ['nobody'] })).toEqual(['Réparer la porte']);
  expect(titles({ owners: ['boris', 'mui'] })).toEqual(['Roof', 'Fig tree']);
  expect(titles({ owners: [] })).toEqual([]);
  expect(titles({ owners: ['mui'], q: 'wood' })).toEqual(['Fig tree']);
});

it('says why dragging is off', () => {
  expect(offBecause(ALL)).toBeNull();
  expect(offBecause({ ...ALL, q: ' ' })).toBeNull();
  expect(offBecause({ q: 'x', owners: [] })).toBe('you search');
  expect(offBecause({ ...ALL, owners: ['mui'] })).toBe('some are hidden');
});
