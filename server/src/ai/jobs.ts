// What Claude still has to do, in the `jobs` table so it survives a restart. At most one open job per project.
//   queued   its turn will come; with run_after, a new try after a failure
//   running
//   waiting  Claude's usage limit was reached. Everything waits until run_after, not just this job
//   done, failed (gave up; someone can press "Try now")
import type { ClaudeWork } from '@house/shared';
import { costEstimate } from '../board/house.js';
import { AppError, bump, empties, getProject } from '../board/projects.js';
import type { DB } from '../db/index.js';

export interface Job {
  id: number;
  project_id: number;
  kind: ClaudeWork['kind'];
  attempts: number;
  waits: number;
}

const LIMITED = "EXISTS (SELECT 1 FROM jobs WHERE status = 'waiting' AND run_after > datetime('now'))";

/** The newest job of each project, as the app shows it. Finished ones have nothing to say. */
export function claudeWork(db: DB): Map<number, ClaudeWork> {
  const limited = !!db.prepare(`SELECT ${LIMITED}`).pluck().get();
  const rows = db.prepare('SELECT project_id, kind, status, run_after FROM jobs WHERE id IN (SELECT MAX(id) FROM jobs GROUP BY project_id)').all() as
    { project_id: number; kind: ClaudeWork['kind']; status: string; run_after: string | null }[];
  const work = new Map<number, ClaudeWork>();
  for (const { project_id, kind, status, run_after } of rows) {
    if (status === 'done') continue;
    const state = status === 'running' ? 'working' : status === 'failed' ? 'failed' : status === 'waiting' || limited ? 'limit' : run_after ? 'failed' : 'working';
    work.set(project_id, { kind, state, again: status !== 'failed' });
  }
  return work;
}

const isOpen = (db: DB, project: number) => !!db.prepare("SELECT 1 FROM jobs WHERE project_id = ? AND status IN ('queued','running','waiting')").get(project);

/** For a new project: when something is empty and it isn't done already. */
export function queueFill(db: DB, project: number): void {
  const row = getProject(db, project);
  if (row.status === 'done' || !empties(row).length || isOpen(db, project)) return;
  db.prepare("INSERT INTO jobs (project_id, kind) VALUES (?, 'fill')").run(project);
  bump();
}

/** "Fill in with Claude": also what a person cleared, because now they ask for it. */
export function askFill(db: DB, project: number, canRun: boolean): void {
  db.transaction(() => {
    if (getProject(db, project).status === 'done') throw new AppError(409, 'done');
    for (const field of ['description', 'steps', 'diy', 'contractor'])
      db.prepare(`UPDATE projects SET ${field}_by = 'empty' WHERE id = ? AND ${field}_by = 'cleared'`).run(project);
    if (isOpen(db, project)) retry(db, project);
    else queueFill(db, project);
    if (!canRun) db.prepare("UPDATE jobs SET status = 'failed', error = 'no Claude token' WHERE project_id = ? AND status = 'queued'").run(project);
    bump();
  })();
}

/** "Re-estimate": the costs again, with what's known now. */
export function askAgain(db: DB, project: number, canRun: boolean): void {
  db.transaction(() => {
    if (getProject(db, project).status === 'done') throw new AppError(409, 'done');
    if (!costEstimate(db, project)) throw new AppError(409, 'no_estimate');
    const open = db.prepare("SELECT id, status FROM jobs WHERE project_id = ? AND status IN ('queued','running','waiting')").get(project) as { id: number; status: string } | undefined;
    if (open?.status === 'running') throw new AppError(409, 'busy');
    if (open) db.prepare("UPDATE jobs SET status = 'done', finished_at = datetime('now') WHERE id = ?").run(open.id);
    db.prepare("INSERT INTO jobs (project_id, kind, status, error) VALUES (?, 'reestimate', ?, ?)").run(project, canRun ? 'queued' : 'failed', canRun ? null : 'no Claude token');
    bump();
  })();
}

/** "Try now". Also ends the wait of the others: if the limit is still there, the first one finds out. */
export function retry(db: DB, project: number): void {
  db.transaction(() => {
    getProject(db, project);
    db.prepare("UPDATE jobs SET status = 'queued', run_after = NULL WHERE status = 'waiting'").run();
    db.prepare(
      `UPDATE jobs SET status = 'queued', run_after = NULL, attempts = 0, waits = 0, error = NULL
       WHERE id = (SELECT MAX(id) FROM jobs WHERE project_id = ?) AND status IN ('queued','failed')`,
    ).run(project);
    bump();
  })();
}

/** Jobs of deleted projects stay put, for when the delete is undone. */
export function nextJob(db: DB): Job | undefined {
  return db
    .prepare(
      `SELECT j.* FROM jobs j JOIN projects p ON p.id = j.project_id
       WHERE j.status IN ('queued','waiting') AND (j.run_after IS NULL OR j.run_after <= datetime('now')) AND p.deleted_at IS NULL AND NOT ${LIMITED}
       ORDER BY j.run_after IS NOT NULL, j.id LIMIT 1`,
    )
    .get() as Job | undefined;
}

/** Milliseconds until something waiting is due. */
export function nextDue(db: DB): number | null {
  const s = db
    .prepare(
      "SELECT MIN(strftime('%s', run_after)) - strftime('%s', 'now') FROM jobs WHERE status IN ('queued','waiting') AND run_after > datetime('now')",
    )
    .pluck()
    .get() as number | null;
  return s === null ? null : Math.max(0, s) * 1000;
}
