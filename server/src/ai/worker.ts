// Does the jobs, one at a time. Claude gets a copy of the project; what comes back only goes where nobody wrote
// anything in the meantime.
import type { Estimate } from '@house/shared';
import { bump, empties, type ProjectRow } from '../board/projects.js';
import type { DB } from '../db/index.js';
import { ClaudeLimitError, type ClaudeTransport } from './claude.js';
import { estimateProject, type EstimateInput, type EstimateResult, roundUp } from './estimate.js';
import { type Job, nextDue, nextJob } from './jobs.js';

const MINUTE = 60_000;
/** After the first and second failure. After the third it stops. */
const RETRY_MS = [5 * MINUTE, 60 * MINUTE];
/** Limits come back after hours, or days for the weekly one. This many times in a row, and something else is wrong. */
const MAX_WAITS = 20;

interface Log {
  info(data: object, text: string): void;
  warn(data: object, text: string): void;
}

const utc = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

export class Worker {
  log: Log = { info() {}, warn() {} };
  private busy: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(
    private readonly db: DB,
    private readonly claude: ClaudeTransport,
  ) {}

  /** Picks up what a restart interrupted. That counts as a try, so a job that crashes the server doesn't do so forever. */
  start(): void {
    this.db
      .prepare("UPDATE jobs SET status = CASE WHEN attempts > ? THEN 'failed' ELSE 'queued' END, run_after = NULL WHERE status = 'running'")
      .run(RETRY_MS.length);
    bump();
    this.kick();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  /** Call when there may be something to do. */
  kick(): void {
    if (this.busy || this.stopped) return;
    clearTimeout(this.timer);
    this.busy = this.work()
      .catch((e: unknown) => this.log.warn({ err: e }, 'jobs stopped'))
      .finally(() => {
        this.busy = null;
        if (this.stopped) return;
        const due = nextDue(this.db);
        if (due === null) return;
        this.timer = setTimeout(() => this.kick(), Math.min(due + 1000, 60 * MINUTE));
        this.timer.unref();
      });
  }

  /** For tests: when everything that can be done now is done. */
  async idle(): Promise<void> {
    while (this.busy) await this.busy;
  }

  private async work() {
    for (let job = nextJob(this.db); job && !this.stopped; job = nextJob(this.db)) await this.run(job);
  }

  private async run(job: Job) {
    const set = (sql: string, ...args: unknown[]) => {
      this.db.prepare(`UPDATE jobs SET ${sql} WHERE id = ?`).run(...args, job.id);
      bump();
    };
    const project = this.db.prepare('SELECT * FROM projects WHERE id = ?').get(job.project_id) as ProjectRow;
    if (project.status === 'done' || (job.kind === 'fill' && !empties(project).length)) return set("status = 'done', finished_at = datetime('now')");

    set("status = 'running', attempts = attempts + 1, run_after = NULL");
    const info = { job: job.id, project: job.project_id, kind: job.kind };
    try {
      const result = await estimateProject(this.claude, this.input(project));
      if (this.stopped) return;
      this.db.transaction(() => {
        this.keep(job, result);
        this.fill(job, result.estimate);
        set("status = 'done', error = NULL, finished_at = datetime('now')");
      })();
      this.log.info({ ...info, seconds: Math.round(result.runs.reduce((n, r) => n + r.durationMs, 0) / 1000), searches: result.runs.flatMap((r) => r.searches).length }, 'estimate done');
    } catch (e) {
      if (this.stopped) return;
      const error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      this.log.warn({ ...info, error }, 'estimate failed');
      const now = Date.now();
      if (e instanceof ClaudeLimitError && job.waits < MAX_WAITS) {
        const reset = e.resetsAt ? e.resetsAt.getTime() + MINUTE : now + 60 * MINUTE;
        const until = Math.min(Math.max(reset, now + 5 * MINUTE), now + 7 * 24 * 60 * MINUTE);
        // Being refused isn't a failed try.
        set("status = 'waiting', attempts = attempts - 1, waits = waits + 1, run_after = ?, error = ?", utc(until), error);
      } else {
        const wait = e instanceof ClaudeLimitError ? undefined : RETRY_MS[job.attempts];
        if (wait === undefined) set("status = 'failed', error = ?, finished_at = datetime('now')", error);
        else set("status = 'queued', run_after = ?, error = ?", utc(now + wait), error);
      }
    }
  }

  private input(p: ProjectRow): EstimateInput {
    const steps = this.db.prepare("SELECT text FROM steps WHERE project_id = ? AND deleted_at IS NULL AND written_by = 'person' ORDER BY position, id").pluck().all(p.id);
    return { title: p.title, description: p.description ?? undefined, steps: steps as string[] };
  }

  private keep(job: Job, { estimate: e, runs }: EstimateResult) {
    this.db
      .prepare(
        `INSERT INTO estimates (project_id, kind, diy_eur, diy_note, contractor_eur, contractor_note, assumptions_json, sources_json, usage_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(job.project_id, job.kind, e.diy.eur, e.diy.note, e.contractor.eur, e.contractor.note, JSON.stringify(e.assumptions), JSON.stringify(e.sources), JSON.stringify(runs));
  }

  /** Each only if it's still empty now: someone may have typed or cleared something while Claude was busy. */
  private fill(job: Job, e: Estimate) {
    const { db } = this;
    const id = job.project_id;
    db.prepare("UPDATE projects SET description = ?, description_by = 'claude' WHERE id = ? AND description_by = 'empty'").run(e.description, id);
    for (const field of ['diy', 'contractor'] as const) {
      const eur = e[field].eur;
      db.prepare(`UPDATE projects SET ${field}_eur = ?, ${field}_by = 'claude' WHERE id = ? AND ${field}_by = 'empty'`).run(eur === null ? null : roundUp(eur), id);
    }
    const steps = db
      .prepare(
        `UPDATE projects SET steps_by = 'claude' WHERE id = ? AND steps_by = 'empty'
         AND NOT EXISTS (SELECT 1 FROM steps WHERE project_id = projects.id AND deleted_at IS NULL)`,
      )
      .run(id).changes;
    if (!steps) return;
    const add = db.prepare(
      `INSERT INTO steps (project_id, text, written_by, position)
       VALUES (?, ?, 'claude', (SELECT COALESCE(MAX(position), 0) + 1 FROM steps WHERE project_id = ?))`,
    );
    for (const text of e.steps) add.run(id, text, id);
  }
}
