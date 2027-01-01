// Comments, and who has read which. The name is a label, not a login, so "only your own" keeps mistakes out, not people.
import type { Person } from '@house/shared';
import type { DB } from '../db/index.js';
import { AppError, bump, getProject } from './projects.js';

export function addComment(db: DB, project: number, author: Person, text: string): void {
  getProject(db, project);
  db.prepare('INSERT INTO comments (project_id, author, body) VALUES (?, ?, ?)').run(project, author, text);
  bump();
}

/** Throws unless it's there, in a project that's there, and `author` wrote it. */
function own(db: DB, id: number, author: Person, deleted = false) {
  const row = db
    .prepare(
      `SELECT c.author, c.body FROM comments c JOIN projects p ON p.id = c.project_id
       WHERE c.id = ? AND p.deleted_at IS NULL AND c.deleted_at IS ${deleted ? 'NOT NULL' : 'NULL'}`,
    )
    .get(id) as { author: Person; body: string } | undefined;
  if (!row) throw new AppError(404, 'not_found');
  if (row.author !== author) throw new AppError(403, 'not_yours');
  return row;
}

export function editComment(db: DB, id: number, author: Person, text: string): void {
  if (own(db, id, author).body === text) return;
  db.prepare("UPDATE comments SET body = ?, edited_at = datetime('now') WHERE id = ?").run(text, id);
  bump();
}

export function setCommentDeleted(db: DB, id: number, author: Person, deleted: boolean): void {
  own(db, id, author, !deleted);
  db.prepare("UPDATE comments SET deleted_at = CASE WHEN ? THEN datetime('now') END WHERE id = ?").run(+deleted, id);
  bump();
}

/** `last` is the newest comment that was on screen, so one that arrives meanwhile stays unread. */
export function markRead(db: DB, project: number, person: Person, last: number): void {
  getProject(db, project);
  const changed = db
    .prepare(
      `INSERT INTO comment_reads (project_id, person, last_read_id)
       SELECT ?, ?, id FROM comments WHERE project_id = ? AND id <= ? ORDER BY id DESC LIMIT 1
       ON CONFLICT DO UPDATE SET last_read_id = excluded.last_read_id WHERE excluded.last_read_id > last_read_id`,
    )
    .run(project, person, project, last).changes;
  if (changed) bump();
}
