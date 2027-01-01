// Steps of a project. Adding, editing, moving or removing one makes the list a person's; ticking one doesn't.
import type { StepPatch } from '@house/shared';
import type { DB } from '../db/index.js';
import { moved } from './order.js';
import { AppError, bump, getProject } from './projects.js';

/** The project a step belongs to, if both are there. */
function projectOf(db: DB, step: number, deleted = false): number {
  const project = db
    .prepare(
      `SELECT p.id FROM steps s JOIN projects p ON p.id = s.project_id
       WHERE s.id = ? AND p.deleted_at IS NULL AND s.deleted_at IS ${deleted ? 'NOT NULL' : 'NULL'}`,
    )
    .pluck()
    .get(step);
  if (typeof project !== 'number') throw new AppError(404, 'not_found');
  return project;
}

/** 'cleared' when a person removed the last one, so Claude doesn't fill them in again by itself. */
function byPerson(db: DB, project: number) {
  db.prepare(
    `UPDATE projects SET updated_at = datetime('now'),
       steps_by = CASE WHEN EXISTS (SELECT 1 FROM steps WHERE project_id = projects.id AND deleted_at IS NULL) THEN 'person' ELSE 'cleared' END
     WHERE id = ?`,
  ).run(project);
}

export function addStep(db: DB, project: number, text: string): void {
  db.transaction(() => {
    getProject(db, project);
    db.prepare(
      `INSERT INTO steps (project_id, text, written_by, position)
       VALUES (?, ?, 'person', (SELECT COALESCE(MAX(position), 0) + 1 FROM steps WHERE project_id = ?))`,
    ).run(project, text, project);
    byPerson(db, project);
    bump();
  })();
}

export function patchStep(db: DB, id: number, patch: StepPatch): void {
  db.transaction(() => {
    const project = projectOf(db, id);
    const old = db.prepare('SELECT text, person, due_date FROM steps WHERE id = ?').get(id) as { text: string; person: string | null; due_date: string | null };
    const { text = old.text, person = old.person, dueDate = old.due_date, done } = patch;
    if (done !== undefined) db.prepare('UPDATE steps SET done = ? WHERE id = ?').run(+done, id);
    if (text !== old.text) db.prepare("UPDATE steps SET text = ?, written_by = 'person' WHERE id = ?").run(text, id);
    if (person !== old.person || dueDate !== old.due_date) db.prepare('UPDATE steps SET person = ?, due_date = ? WHERE id = ?').run(person, dueDate, id);
    if (text !== old.text || person !== old.person || dueDate !== old.due_date) byPerson(db, project);
    bump();
  })();
}

export function moveStep(db: DB, id: number, number: number): void {
  db.transaction(() => {
    const project = projectOf(db, id);
    const rows = db.prepare('SELECT id, deleted_at IS NULL AS visible FROM steps WHERE project_id = ? ORDER BY position, id').all(project) as
      { id: number; visible: number }[];
    const save = db.prepare('UPDATE steps SET position = ? WHERE id = ?');
    moved(rows.map((r) => ({ id: r.id, visible: !!r.visible })), id, number).forEach((rowId, i) => save.run(i + 1, rowId));
    byPerson(db, project);
    bump();
  })();
}

export function setStepDeleted(db: DB, id: number, deleted: boolean): void {
  db.transaction(() => {
    const project = projectOf(db, id, !deleted);
    db.prepare("UPDATE steps SET deleted_at = CASE WHEN ? THEN datetime('now') END WHERE id = ?").run(+deleted, id);
    byPerson(db, project);
    bump();
  })();
}
