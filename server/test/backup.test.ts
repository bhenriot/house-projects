import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { backup, restore } from '../src/backup.js';
import { createProject, readBoard } from '../src/board/projects.js';
import { DB_FILE, type DB, migrate, openDb } from '../src/db/index.js';
import { attachPictures, cleanPictures } from '../src/pictures/store.js';

let root: string, data: string, backups: string, db: DB;
const open = (dir: string) => openDb(path.join(dir, DB_FILE));
const key = (n: number) => String(n).padStart(24, '0');
const files = (dir: string) => fs.readdirSync(path.join(dir, 'pictures')).sort();

function addProject(title: string, n: number) {
  fs.mkdirSync(path.join(data, 'pictures'), { recursive: true });
  for (const size of ['card', 'full']) fs.writeFileSync(path.join(data, 'pictures', `${key(n)}-${size}.webp`), `${title} ${size}`);
  db.prepare('INSERT INTO staged_pictures (file_key, width, height) VALUES (?, 1, 1)').run(key(n));
  const id = createProject(db, { title });
  attachPictures(db, id, [key(n)]);
  return id;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T04:10:00') });
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'house-backup-'));
  data = path.join(root, 'data');
  backups = path.join(root, 'backups');
  fs.mkdirSync(backups);
  db = open(data);
  migrate(db);
});
afterEach(() => {
  vi.useRealTimers();
  if (db.open) db.close();
  fs.rmSync(root, { recursive: true });
});
const nextDay = () => vi.setSystemTime(Date.now() + 24 * 3600_000);

test('a backup goes into an empty data folder as the same projects and pictures', async () => {
  addProject('Roof', 1);
  addProject('Bathroom', 2);
  const { name, missing } = await backup(db, data, backups);
  expect(name).toBe('2027-01-01_041000');
  expect(missing).toEqual([]);

  const fresh = path.join(root, 'fresh');
  expect(await restore(fresh, backups, name)).toEqual({ projects: 2, pictures: 2, before: null });
  const copy = open(fresh);
  expect(readBoard(copy).projects).toEqual(readBoard(db).projects);
  copy.close();
  expect(files(fresh)).toEqual(files(data));
  expect(fs.readFileSync(path.join(fresh, 'pictures', `${key(1)}-full.webp`), 'utf8')).toBe('Roof full');
});

test('keeps 14, and every picture only once', async () => {
  addProject('Roof', 1);
  for (let i = 0; i < 16; i++) {
    await backup(db, data, backups);
    nextDay();
  }
  const kept = fs.readdirSync(backups).sort();
  expect(kept).toHaveLength(14);
  expect(kept[0]).toBe('2027-01-03_041000');
  expect(fs.statSync(path.join(backups, kept[0], 'pictures', `${key(1)}-full.webp`)).nlink).toBe(14);
});

test('a missing picture is reported, and the rest is still saved', async () => {
  addProject('Roof', 1);
  fs.rmSync(path.join(data, 'pictures', `${key(1)}-full.webp`));
  const { name, missing } = await backup(db, data, backups);
  expect(missing).toEqual([`${key(1)}-full.webp`]);
  expect(files(path.join(backups, name))).toEqual([`${key(1)}-card.webp`]);
});

test('restoring over newer projects saves those first', async () => {
  addProject('Roof', 1);
  const { name } = await backup(db, data, backups);
  nextDay();
  addProject('Mistake', 2);
  await expect(restore(data, backups, name)).rejects.toThrow('still running');
  expect(readBoard(db).projects).toHaveLength(2);
  db.close();

  const { before } = await restore(data, backups, name);
  db = open(data);
  expect(readBoard(db).projects.map((p) => p.title)).toEqual(['Roof']);
  expect(files(data)).toHaveLength(2);
  db.close();

  await restore(data, backups, before!);
  db = open(data);
  expect(readBoard(db).projects).toHaveLength(2);
  expect(files(data)).toHaveLength(4);
});

test('a damaged database can be replaced', async () => {
  addProject('Roof', 1);
  const { name } = await backup(db, data, backups);
  db.close();
  fs.writeFileSync(path.join(data, DB_FILE), 'not a database');
  const { before } = await restore(data, backups, name);
  expect(fs.readFileSync(path.join(backups, before!), 'utf8')).toBe('not a database');
  db = open(data);
  expect(readBoard(db).projects).toHaveLength(1);
});

test('an unknown backup changes nothing', async () => {
  addProject('Roof', 1);
  db.close();
  await expect(restore(data, backups, '../data')).rejects.toThrow('No backup');
  await expect(restore(data, backups, '2020-01-01_000000')).rejects.toThrow('No backup');
  db = open(data);
  expect(readBoard(db).projects).toHaveLength(1);
});

test('pictures go 30 days after their project was deleted', async () => {
  addProject('Kept', 1);
  const recent = addProject('Recent', 2);
  const old = addProject('Old', 3);
  const removed = db.prepare("UPDATE projects SET deleted_at = datetime('now', ?) WHERE id = ?");
  removed.run('-29 days', recent);
  removed.run('-31 days', old);
  expect(await cleanPictures(db, data)).toBe(1);
  expect(files(data).map((f) => f.slice(0, 24))).toEqual([key(1), key(1), key(2), key(2)]);
  expect(await cleanPictures(db, data)).toBe(0);
});
