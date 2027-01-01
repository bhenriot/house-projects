// Production holds real projects: a new version has to open the first live one's database and change nothing in it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';
import { Worker } from '../src/ai/worker.js';
import { readBoard } from '../src/board/projects.js';
import { migrate, openDb } from '../src/db/index.js';

it('opens a database of the first release with everything in it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'house-upgrade-'));
  const file = path.join(dir, 'old.db');
  fs.copyFileSync(fileURLToPath(new URL('fixtures/first-release.db', import.meta.url)), file);
  const db = openDb(file);
  const rows = () => ['projects', 'steps', 'pictures', 'people'].map((t) => db.prepare(`SELECT * FROM ${t}`).all());
  const before = rows();
  migrate(db);
  expect(rows()).toEqual(before);
  expect(db.pragma('foreign_key_check')).toEqual([]);

  const [roof, drawers, hallway] = readBoard(db).projects;
  expect(roof).toMatchObject({
    number: 1, title: 'House Roof Insulation', owner: 'boris', helpers: ['contractor'], contractorLabel: 'Roofer', description: 'Too hot in July.', descriptionBy: 'person',
    stepsBy: 'person', diyBy: 'empty', contractorEur: 9000, contractorBy: 'person', comments: [],
  });
  expect(roof!.steps.map((s) => [s.text, s.done])).toEqual([['Clear the attic', true], ['Measure', false]]);
  expect(roof!.pictures).toHaveLength(2);
  expect(drawers).toMatchObject({ number: 2, descriptionBy: 'cleared', stepsBy: 'empty' });
  expect(hallway).toMatchObject({ number: null, status: 'done', diyEur: 180 });

  // Deploying doesn't make Claude start on the projects that are already there.
  const claude = vi.fn();
  const worker = new Worker(db, { send: claude });
  worker.start();
  await worker.idle();
  worker.stop();
  expect(claude).not.toHaveBeenCalled();
  expect(db.prepare('SELECT COUNT(*) FROM jobs').pluck().get()).toBe(0);
  db.close();
  fs.rmSync(dir, { recursive: true });
});
