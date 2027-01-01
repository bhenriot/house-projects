// Picture files in DATA_DIR/pictures, and their rows. A picture is first sent on its own ("staged"), then given to a
// project, so "Add project" can show it before the project exists.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { DB } from '../db/index.js';
import { AppError, bump, getProject } from '../board/projects.js';
import { moved } from '../board/order.js';
import { convert } from './convert.js';

export const SIZES = ['card', 'full'] as const;
const KEEP_STAGED_DAYS = 7;
const KEEP_DELETED_DAYS = 30;

export interface PictureStore {
  add(input: Buffer, sourceUrl: string | null): Promise<{ key: string; width: number; height: number }>;
  file(key: string, size: (typeof SIZES)[number]): string;
}

export const picturesDir = (dataDir: string) => path.join(dataDir, 'pictures');
export const pictureFile = (key: string, size: (typeof SIZES)[number]) => `${key}-${size}.webp`;

/** Removes pictures nobody can see any more: sent for a project that was never saved, or of a project deleted long ago. */
export async function cleanPictures(db: DB, dataDir: string): Promise<number> {
  // In one go, so a picture put to use or a project put back in the meantime is safe.
  const keys = db.transaction(() => [
    ...db.prepare("DELETE FROM staged_pictures WHERE created_at < datetime('now', ?) RETURNING file_key").pluck().all(`-${KEEP_STAGED_DAYS} days`),
    ...db
      .prepare("DELETE FROM pictures WHERE project_id IN (SELECT id FROM projects WHERE deleted_at < datetime('now', ?)) RETURNING file_key")
      .pluck()
      .all(`-${KEEP_DELETED_DAYS} days`),
  ])() as string[];
  for (const key of keys) for (const size of SIZES) await fs.rm(path.join(picturesDir(dataDir), pictureFile(key, size)), { force: true });
  return keys.length;
}

export function pictureStore(db: DB, dataDir: string): PictureStore {
  const dir = picturesDir(dataDir);
  const file: PictureStore['file'] = (key, size) => path.join(dir, pictureFile(key, size));

  return {
    file,
    async add(input, sourceUrl) {
      await cleanPictures(db, dataDir);
      const { card, full, width, height } = await convert(input);
      const key = randomBytes(12).toString('hex');
      await fs.mkdir(dir, { recursive: true });
      await Promise.all([fs.writeFile(file(key, 'card'), card), fs.writeFile(file(key, 'full'), full)]);
      db.prepare('INSERT INTO staged_pictures (file_key, source_url, width, height) VALUES (?, ?, ?, ?)').run(key, sourceUrl, width, height);
      return { key, width, height };
    },
  };
}

/** The main picture is always the first one that isn't deleted. */
function syncMain(db: DB, projectId: number) {
  db.prepare('UPDATE pictures SET is_main = 0 WHERE project_id = ?').run(projectId);
  db.prepare(
    'UPDATE pictures SET is_main = 1 WHERE id = (SELECT id FROM pictures WHERE project_id = ? AND deleted_at IS NULL ORDER BY position, id LIMIT 1)',
  ).run(projectId);
}

/** Gives staged pictures to a project, after the ones it has. */
export function attachPictures(db: DB, projectId: number, keys: string[]): void {
  db.transaction(() => {
    getProject(db, projectId);
    for (const key of keys) {
      // Already there: the answer to an earlier try got lost.
      if (db.prepare('SELECT 1 FROM pictures WHERE file_key = ? AND project_id = ?').get(key, projectId)) continue;
      const added = db
        .prepare(
          `INSERT INTO pictures (project_id, file_key, source_url, width, height, position)
           SELECT ?, file_key, source_url, width, height, (SELECT COALESCE(MAX(position), 0) + 1 FROM pictures WHERE project_id = ?)
           FROM staged_pictures WHERE file_key = ?`,
        )
        .run(projectId, projectId, key);
      if (!added.changes) throw new AppError(422, 'picture_gone');
      db.prepare('DELETE FROM staged_pictures WHERE file_key = ?').run(key);
    }
    syncMain(db, projectId);
    bump();
  })();
}

function projectOf(db: DB, id: number, deleted: boolean): number {
  const project = db.prepare(`SELECT project_id FROM pictures WHERE id = ? AND deleted_at IS ${deleted ? 'NOT NULL' : 'NULL'}`).pluck().get(id);
  if (typeof project !== 'number') throw new AppError(404, 'not_found');
  return project;
}

/** To place `number`. Place 1 makes it the main picture. */
export function movePicture(db: DB, id: number, number: number): void {
  db.transaction(() => {
    const project = projectOf(db, id, false);
    const rows = db.prepare('SELECT id, deleted_at IS NULL AS visible FROM pictures WHERE project_id = ? ORDER BY position, id').all(project) as
      { id: number; visible: number }[];
    const save = db.prepare('UPDATE pictures SET position = ? WHERE id = ?');
    moved(rows.map((r) => ({ id: r.id, visible: !!r.visible })), id, number).forEach((rowId, i) => save.run(i + 1, rowId));
    syncMain(db, project);
    bump();
  })();
}

export function setPictureDeleted(db: DB, id: number, deleted: boolean): void {
  db.transaction(() => {
    const project = projectOf(db, id, !deleted);
    db.prepare("UPDATE pictures SET deleted_at = CASE WHEN ? THEN datetime('now') END WHERE id = ?").run(+deleted, id);
    syncMain(db, project);
    bump();
  })();
}
