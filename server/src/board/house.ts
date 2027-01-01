// What's known about the house and about each project: answers from Settings and corrected guesses. And what the page
// says about Claude's costs: which guesses are behind them, and which corrections they don't use yet.
import { type Answer, type Assumption, type CostBasis, type Fact, factKey, factsIn, type Guess, hasAnswer, type House, QUESTIONS, type Source } from '@house/shared';
import type { z } from 'zod';
import type { NewAnswer } from '@house/shared';
import type { DB } from '../db/index.js';
import { AppError, bump, getProject } from './projects.js';

interface FactRow {
  id: number;
  key: string;
  label: string;
  origin: 'question' | 'correction';
  value: string | null;
  unit: string | null;
  own_words: string | null;
  skipped: number;
  updated_at: string;
}

const NOW = "strftime('%Y-%m-%d %H:%M:%f', 'now')";
const questionKey = (key: string) => `question:${key}`;
const rows = (db: DB) => db.prepare('SELECT * FROM house_facts WHERE deleted_at IS NULL ORDER BY updated_at, id').all() as FactRow[];
const answerIn = (r: FactRow): Answer => ({ picks: JSON.parse(r.value ?? '[]') as string[][], words: r.own_words ?? '', skipped: !!r.skipped });

export function readHouse(db: DB): House {
  const all = rows(db);
  const answers: House['answers'] = {};
  for (const { key } of QUESTIONS) {
    const row = all.find((r) => r.key === questionKey(key));
    if (row) answers[key] = answerIn(row);
  }
  const facts = all.filter((r) => r.origin === 'correction').sort((a, b) => a.id - b.id);
  return { answers, facts: facts.map(({ id, label, value, unit }) => ({ id, label, value: value!, unit })) };
}

/** Everything known about the house, for Claude. The same thing said twice: the last time counts. */
function houseFacts(db: DB): Map<string, Fact> {
  const facts = new Map<string, Fact>();
  for (const r of rows(db)) {
    const question = r.origin === 'question' && QUESTIONS.find((q) => questionKey(q.key) === r.key);
    for (const f of question ? factsIn(question, answerIn(r)) : r.origin === 'correction' ? [{ label: r.label, value: r.value!, unit: r.unit }] : []) {
      facts.delete(factKey(f.label));
      facts.set(factKey(f.label), f);
    }
  }
  return facts;
}
const projectFacts = (db: DB, project: number) =>
  new Map((db.prepare('SELECT label, value, unit FROM project_facts WHERE project_id = ? ORDER BY id').all(project) as Fact[]).map((f) => [factKey(f.label), f]));

export function factsFor(db: DB, project: number): { houseFacts: Fact[]; projectFacts: Fact[] } {
  const own = projectFacts(db, project);
  return { houseFacts: [...houseFacts(db)].filter(([key]) => !own.has(key)).map(([, f]) => f), projectFacts: [...own.values()] };
}

export function saveAnswer(db: DB, key: string, { picks, words, skipped }: z.infer<typeof NewAnswer>): void {
  const question = QUESTIONS.find((q) => q.key === key);
  if (!question) throw new AppError(404, 'not_found');
  question.parts.forEach((part, i) => {
    const given = picks[i] ?? [];
    const ok = 'unit' in part ? given.length <= 1 && given.every((x) => /^\d{1,6}([.,]\d{1,2})?$/.test(x)) : given.every((x) => part.options.includes(x)) && (part.many || given.length <= 1);
    if (!ok) throw new AppError(400, 'invalid');
  });
  if (picks.length > question.parts.length) throw new AppError(400, 'invalid');
  const answered = hasAnswer({ picks, words });
  const value = picks.some((p) => p.length) ? JSON.stringify(question.parts.map((_, i) => picks[i] ?? [])) : null;
  db.transaction(() => {
    const old = rows(db).find((r) => r.key === questionKey(key));
    // Skipping leaves an earlier answer as it is.
    if (skipped && old) return;
    const skip = +(skipped || !answered);
    if (old && old.value === value && (old.own_words ?? '') === words && old.skipped === skip) return;
    if (old) db.prepare(`UPDATE house_facts SET value = ?, own_words = ?, skipped = ?, updated_at = ${NOW} WHERE id = ?`).run(value, words || null, skip, old.id);
    else
      db.prepare(`INSERT INTO house_facts (key, label, origin, value, own_words, skipped, updated_at) VALUES (?, ?, 'question', ?, ?, ?, ${NOW})`)
        .run(questionKey(key), question.name, value, words || null, skip);
    bump();
  })();
}

/** "95 m²" typed in the field for "95", with the unit already beside it. */
const withoutUnit = (value: string, unit: string | null) => (unit && value.toLowerCase().endsWith(unit.toLowerCase()) ? value.slice(0, -unit.length).trim() || value : value);

/** Saved under the guess's own name: with another one, Claude may take it for something else (seen in the trial). */
export function correctGuess(db: DB, project: number, label: string, typed: string): void {
  db.transaction(() => {
    getProject(db, project);
    const guess = readBasis(db, project)?.guesses.find((g) => factKey(g.label) === factKey(label));
    if (!guess) throw new AppError(404, 'not_found');
    const value = withoutUnit(typed, guess.unit);
    const key = factKey(guess.label);
    if (guess.about === 'house')
      db.prepare(
        `INSERT INTO house_facts (key, label, origin, value, unit, from_project_id, updated_at) VALUES (?, ?, 'correction', ?, ?, ?, ${NOW})
         ON CONFLICT (key) WHERE deleted_at IS NULL DO UPDATE SET value = excluded.value, unit = excluded.unit, from_project_id = excluded.from_project_id, updated_at = excluded.updated_at`,
      ).run(key, guess.label, value, guess.unit, project);
    else
      db.prepare(
        `INSERT INTO project_facts (project_id, key, label, value, unit, updated_at) VALUES (?, ?, ?, ?, ?, ${NOW})
         ON CONFLICT (project_id, key) DO UPDATE SET value = excluded.value, unit = excluded.unit, updated_at = excluded.updated_at`,
      ).run(project, key, guess.label, value, guess.unit);
    bump();
  })();
}

const learned = (db: DB, id: number, deleted = false) => {
  const row = db.prepare(`SELECT * FROM house_facts WHERE id = ? AND origin = 'correction' AND deleted_at IS ${deleted ? 'NOT NULL' : 'NULL'}`).get(id) as FactRow | undefined;
  if (!row) throw new AppError(404, 'not_found');
  return row;
};
export function editFact(db: DB, id: number, typed: string): void {
  const row = learned(db, id);
  const value = withoutUnit(typed, row.unit);
  if (value === row.value) return;
  db.prepare(`UPDATE house_facts SET value = ?, updated_at = ${NOW} WHERE id = ?`).run(value, id);
  bump();
}
export function removeFact(db: DB, id: number): void {
  learned(db, id);
  db.prepare("UPDATE house_facts SET deleted_at = datetime('now') WHERE id = ?").run(id);
  bump();
}
/** Undo. If the same guess was corrected again meanwhile, that one stays. */
export function restoreFact(db: DB, id: number): void {
  const { key } = learned(db, id, true);
  if (db.prepare('SELECT 1 FROM house_facts WHERE key = ? AND deleted_at IS NULL').get(key)) return;
  db.prepare('UPDATE house_facts SET deleted_at = NULL WHERE id = ?').run(id);
  bump();
}

// ---------- behind Claude's costs ----------

interface EstimateRow {
  id: number;
  diy_eur: number | null;
  diy_note: string;
  contractor_eur: number | null;
  contractor_note: string;
  assumptions_json: string;
  sources_json: string;
  facts_json: string;
  diy_offer: number | null;
  contractor_offer: number | null;
}
export interface StoredEstimate {
  id: number;
  diy: { eur: number | null; note: string };
  contractor: { eur: number | null; note: string };
  assumptions: Assumption[];
  sources: Source[];
  /** What Claude was given. */
  facts: Fact[];
  diyOffer: number | null;
  contractorOffer: number | null;
}
/** The estimate the costs on the page come from. */
export function costEstimate(db: DB, project: number): StoredEstimate | null {
  const r = db.prepare('SELECT * FROM estimates WHERE project_id = ? AND for_costs = 1 ORDER BY id DESC LIMIT 1').get(project) as EstimateRow | undefined;
  return r
    ? {
        id: r.id,
        diy: { eur: r.diy_eur, note: r.diy_note },
        contractor: { eur: r.contractor_eur, note: r.contractor_note },
        assumptions: JSON.parse(r.assumptions_json) as Assumption[],
        sources: JSON.parse(r.sources_json) as Source[],
        facts: JSON.parse(r.facts_json) as Fact[],
        diyOffer: r.diy_offer,
        contractorOffer: r.contractor_offer,
      }
    : null;
}

const inWords = (f: Pick<Fact, 'value' | 'unit'>) => (f.unit ? `${f.value} ${f.unit}` : f.value);

export function readBasis(db: DB, project: number, house = houseFacts(db)): CostBasis | null {
  const e = costEstimate(db, project);
  if (!e) return null;
  const own = projectFacts(db, project);
  const now = (key: string) => own.get(key) ?? house.get(key);
  const used = new Map(e.facts.map((f) => [factKey(f.label), f]));
  const guesses: Guess[] = [];
  const row = (label: string, about: Guess['about'], costs: Pick<Fact, 'value' | 'unit'>, fact?: Fact) => {
    const { value, unit } = fact ?? costs;
    const differs = inWords({ value, unit }) !== inWords(costs);
    guesses.push({ label, value, unit, about, fromYou: !!fact, costsUse: differs ? inWords(costs) : null });
  };
  for (const a of e.assumptions) if (!used.has(factKey(a.label))) row(a.label, a.about, a, now(factKey(a.label)));

  // Corrections the costs do use aren't guesses any more, but this is where they were made.
  const once = new Map<string, Guess['about']>();
  for (const json of db.prepare('SELECT assumptions_json FROM estimates WHERE project_id = ?').pluck().all(project) as string[])
    for (const a of JSON.parse(json) as Assumption[]) once.set(factKey(a.label), a.about);
  for (const [key, f] of used) {
    const fact = now(key);
    if (fact && (own.has(key) || once.has(key))) row(f.label, own.has(key) ? 'project' : 'house', f, fact);
  }
  return {
    guesses: [...guesses.filter((g) => g.fromYou), ...guesses.filter((g) => !g.fromYou)],
    sources: e.sources,
    diyNote: e.diy.note,
    contractorNote: e.contractor.note,
    diyOffer: e.diyOffer,
    contractorOffer: e.contractorOffer,
  };
}
export const readBases = (db: DB, projects: number[]): Map<number, CostBasis | null> => {
  const house = houseFacts(db);
  return new Map(projects.map((id) => [id, readBasis(db, id, house)]));
};

/** Use Claude's new figure instead of one's own, or keep one's own. */
export function answerOffer(db: DB, project: number, cost: 'diy' | 'contractor', use: boolean): void {
  db.transaction(() => {
    getProject(db, project);
    const e = costEstimate(db, project);
    const offer = e && (cost === 'diy' ? e.diyOffer : e.contractorOffer);
    if (!e || !offer) throw new AppError(409, 'no_offer');
    if (use) {
      // The database lets Claude write only where nobody did.
      db.prepare(`UPDATE projects SET ${cost}_eur = NULL, ${cost}_by = 'empty' WHERE id = ?`).run(project);
      db.prepare(`UPDATE projects SET ${cost}_eur = ?, ${cost}_by = 'claude' WHERE id = ?`).run(offer, project);
    }
    db.prepare(`UPDATE estimates SET ${cost}_offer = NULL WHERE project_id = ?`).run(project);
    bump();
  })();
}
