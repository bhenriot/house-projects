// Projects in the database: read the board, create, edit per field, order, delete and undo.
import type { Board, ClaudeWork, Comment, Helper, Person, NewProject, Picture, Project, ProjectPatch, Step } from '@house/shared';
import type { DB } from '../db/index.js';
import { claudeWork } from '../ai/jobs.js';
import { readBases, readHouse } from './house.js';
import { moved } from './order.js';

/** Something the app asked for that can't be done. `code` is for the app, never shown as is. */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
  ) {
    super(code);
  }
}
const notFound = () => new AppError(404, 'not_found');

// Starts at the clock, so it still grows after a restart.
let rev = Date.now() * 1000;
/** Call after every change. */
export const bump = () => void rev++;

export interface ProjectRow {
  id: number;
  title: string;
  status: Project['status'];
  owner: Project['owner'];
  description: string | null;
  description_by: Project['descriptionBy'];
  steps_by: Project['stepsBy'];
  diy_eur: number | null;
  diy_by: Project['diyBy'];
  contractor_eur: number | null;
  contractor_by: Project['contractorBy'];
  target_date: string | null;
  best_season: Project['bestSeason'];
}

function group<T extends { project_id: number }>(rows: T[]): Map<number, T[]> {
  const map = new Map<number, T[]>();
  for (const row of rows) {
    const list = map.get(row.project_id);
    if (list) list.push(row);
    else map.set(row.project_id, [row]);
  }
  return map;
}

/** Fields Claude may fill. */
export const empties = (r: ProjectRow) =>
  (['description_by', 'steps_by', 'diy_by', 'contractor_by'] as const).filter((by) => r[by] === 'empty');

/** A failure stops mattering when people filled in the rest themselves, or finished the project. */
function showWork(r: ProjectRow, work: ClaudeWork | undefined): ClaudeWork | null {
  if (!work || r.status === 'done') return null;
  return work.state === 'working' || work.kind === 'reestimate' || empties(r).length ? work : null;
}

export function readBoard(db: DB): Board {
  return db.transaction(() => {
    const rows = db
      .prepare(
        `SELECT * FROM projects WHERE deleted_at IS NULL
         ORDER BY status = 'done', CASE WHEN status = 'done' THEN done_at END DESC, position, id`,
      )
      .all() as ProjectRow[];
    const pictures = group(
      db.prepare('SELECT project_id, id, file_key AS key, width, height FROM pictures WHERE deleted_at IS NULL ORDER BY position, id').all() as
        (Picture & { project_id: number })[],
    );
    const steps = group(
      db.prepare('SELECT project_id, id, text, done, person, due_date FROM steps WHERE deleted_at IS NULL ORDER BY position, id').all() as
        { project_id: number; id: number; text: string; done: number; person: Step['person']; due_date: string | null }[],
    );
    const people = group(
      db.prepare('SELECT project_id, who, label, involved FROM people ORDER BY who').all() as
        { project_id: number; who: Helper; label: string | null; involved: number }[],
    );
    const comments = group(
      db
        .prepare(
          `SELECT project_id, id, author, body AS text, strftime('%Y-%m-%dT%H:%M:%SZ', created_at) AS at, edited_at IS NOT NULL AS edited
           FROM comments WHERE deleted_at IS NULL ORDER BY id`,
        )
        .all() as (Omit<Comment, 'edited'> & { project_id: number; edited: number })[],
    );
    const reads = group(db.prepare('SELECT project_id, person, last_read_id AS last FROM comment_reads').all() as { project_id: number; person: Person; last: number }[]);
    const work = claudeWork(db);
    const bases = readBases(db, rows.map((r) => r.id));
    return {
      rev,
      house: readHouse(db),
      projects: rows.map((r, i): Project => {
        const who = people.get(r.id) ?? [];
        return {
          id: r.id,
          number: r.status === 'done' ? null : i + 1,
          title: r.title,
          status: r.status,
          owner: r.owner,
          helpers: (['boris', 'mui', 'contractor'] as const).filter((h) => who.some((p) => p.who === h && p.involved)),
          contractorLabel: who.find((p) => p.who === 'contractor')?.label ?? null,
          description: r.description,
          descriptionBy: r.description_by,
          steps: (steps.get(r.id) ?? []).map((s) => ({ id: s.id, text: s.text, done: !!s.done, person: s.person, dueDate: s.due_date })),
          stepsBy: r.steps_by,
          diyEur: r.diy_eur,
          diyBy: r.diy_by,
          contractorEur: r.contractor_eur,
          contractorBy: r.contractor_by,
          targetDate: r.target_date,
          bestSeason: r.best_season,
          pictures: (pictures.get(r.id) ?? []).map(({ id, key, width, height }) => ({ id, key, width, height })),
          claude: showWork(r, work.get(r.id)),
          basis: bases.get(r.id) ?? null,
          comments: (comments.get(r.id) ?? []).map(({ id, author, text, at, edited }) => ({ id, author, text, at, edited: !!edited })),
          read: { boris: 0, mui: 0, ...Object.fromEntries((reads.get(r.id) ?? []).map((x) => [x.person, x.last])) },
        };
      }),
    };
  })();
}

/** The project, unless it's deleted or never was. */
export function getProject(db: DB, id: number): ProjectRow {
  const row = db.prepare('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL').get(id) as ProjectRow | undefined;
  if (!row) throw notFound();
  return row;
}

const nextPosition = (db: DB) => db.prepare('SELECT COALESCE(MAX(position), 0) + 1 FROM projects').pluck().get() as number;

export function createProject(db: DB, input: NewProject): number {
  return db.transaction(() => {
    const { title, steps, pictures: _pictures, ...fields } = input;
    const id = Number(db.prepare('INSERT INTO projects (title, position) VALUES (?, ?)').run(title, nextPosition(db)).lastInsertRowid);
    patchProject(db, id, fields);
    if (steps?.length) {
      db.prepare("UPDATE projects SET steps_by = 'person' WHERE id = ?").run(id);
      const add = db.prepare("INSERT INTO steps (project_id, text, written_by, position) VALUES (?, ?, 'person', ?)");
      steps.forEach((text, i) => add.run(id, text, i + 1));
    }
    bump();
    return id;
  })();
}

export function patchProject(db: DB, id: number, patch: ProjectPatch): void {
  db.transaction(() => {
    const old = getProject(db, id);
    const set = (sql: string, ...args: unknown[]) => db.prepare(`UPDATE projects SET ${sql} WHERE id = ?`).run(...args, id);

    if (patch.title !== undefined) set('title = ?', patch.title);
    if (patch.owner !== undefined) set('owner = ?', patch.owner);
    if (patch.targetDate !== undefined) set('target_date = ?', patch.targetDate);
    if (patch.bestSeason !== undefined) set('best_season = ?', patch.bestSeason);

    // Who wrote it changes only when the value does: looking at Claude's text and leaving doesn't make it yours.
    if (patch.description !== undefined && patch.description !== (old.description ?? ''))
      set('description = ?, description_by = ?', patch.description || null, patch.description ? 'person' : 'cleared');
    if (patch.diyEur !== undefined && patch.diyEur !== old.diy_eur)
      set('diy_eur = ?, diy_by = ?', patch.diyEur, patch.diyEur === null ? 'cleared' : 'person');
    // Whoever changes the cost has made their choice.
    for (const [cost, now, before] of [['diy', patch.diyEur, old.diy_eur], ['contractor', patch.contractorEur, old.contractor_eur]] as const)
      if (now !== undefined && now !== before) db.prepare(`UPDATE estimates SET ${cost}_offer = NULL WHERE project_id = ?`).run(id);
    if (patch.contractorEur !== undefined && patch.contractorEur !== old.contractor_eur)
      set('contractor_eur = ?, contractor_by = ?', patch.contractorEur, patch.contractorEur === null ? 'cleared' : 'person');

    if (patch.status !== undefined && patch.status !== old.status) {
      if (patch.status === 'done') set("status = 'done', done_at = strftime('%Y-%m-%d %H:%M:%f', 'now')");
      else if (old.status === 'done' && !patch.keepPlace) set('status = ?, done_at = NULL, position = ?', patch.status, nextPosition(db));
      else set('status = ?, done_at = NULL', patch.status);
    }

    for (const [who, involved] of Object.entries(patch.helpers ?? {}))
      if (involved !== undefined)
        db.prepare('INSERT INTO people (project_id, who, involved) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET involved = excluded.involved').run(id, who, +involved);
    if (patch.contractorLabel !== undefined)
      db.prepare(
        "INSERT INTO people (project_id, who, label, involved) VALUES (?, 'contractor', ?, 0) ON CONFLICT DO UPDATE SET label = excluded.label",
      ).run(id, patch.contractorLabel || null);

    set("updated_at = datetime('now')");
    bump();
  })();
}

export function moveProject(db: DB, id: number, number: number): void {
  db.transaction(() => {
    if (getProject(db, id).status === 'done') throw new AppError(409, 'done');
    const rows = db.prepare("SELECT id, deleted_at IS NULL AND status <> 'done' AS visible FROM projects ORDER BY position, id").all() as
      { id: number; visible: number }[];
    const save = db.prepare('UPDATE projects SET position = ? WHERE id = ?');
    moved(rows.map((r) => ({ id: r.id, visible: !!r.visible })), id, number).forEach((rowId, i) => save.run(i + 1, rowId));
    bump();
  })();
}

export function deleteProject(db: DB, id: number): void {
  getProject(db, id);
  db.prepare("UPDATE projects SET deleted_at = datetime('now') WHERE id = ?").run(id);
  bump();
}

/** Undo of delete: back in the same place, also when others moved meanwhile. */
export function restoreProject(db: DB, id: number): void {
  if (!db.prepare('UPDATE projects SET deleted_at = NULL WHERE id = ?').run(id).changes) throw notFound();
  bump();
}
