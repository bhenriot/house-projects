// The rules from docs/PLAN.md that the database itself enforces.
import { beforeEach, describe, expect, it } from 'vitest';
import { type DB, migrate, openDb } from '../src/db/index.js';

let db: DB;
const run = (sql: string, ...args: unknown[]) => db.prepare(sql).run(...args);
const one = (sql: string) => db.prepare(sql).get();

beforeEach(() => {
  db = openDb(':memory:');
  migrate(db);
  run("INSERT INTO projects (title, position) VALUES ('House Roof Insulation', 1)");
});

it('migrating twice changes nothing', () => expect(migrate(db)).toEqual([]));
it('needs a title', () => expect(() => run("INSERT INTO projects (title, position) VALUES ('  ', 2)")).toThrow());

describe('who wrote a field', () => {
  it('lets Claude fill an empty field and replace its own', () => {
    run("UPDATE projects SET description = 'a', description_by = 'claude', diy_eur = 4000, diy_by = 'claude'");
    run("UPDATE projects SET description = 'b', description_by = 'claude', diy_eur = 5000, diy_by = 'claude'");
    expect(one('SELECT description, diy_eur FROM projects')).toEqual({ description: 'b', diy_eur: 5000 });
  });

  it('never lets Claude write over a person', () => {
    run(`UPDATE projects SET description = 'mine', description_by = 'person', steps_by = 'person',
         diy_eur = 1, diy_by = 'person', contractor_eur = 2, contractor_by = 'person'`);
    expect(() => run("UPDATE projects SET description = 'x', description_by = 'claude'")).toThrow(/belongs to a person/);
    expect(() => run("UPDATE projects SET steps_by = 'claude'")).toThrow(/belong to a person/);
    expect(() => run("UPDATE projects SET diy_eur = 9, diy_by = 'claude'")).toThrow(/belongs to a person/);
    expect(() => run("UPDATE projects SET contractor_eur = 9, contractor_by = 'claude'")).toThrow(/belongs to a person/);
    expect(() => run("INSERT INTO steps (project_id, text, written_by, position) VALUES (1, 'x', 'claude', 1)")).toThrow(/belong to a person/);
  });

  it('keeps a cleared suggestion empty until someone asks Claude again', () => {
    run("UPDATE projects SET description = 'a', description_by = 'claude'");
    run("UPDATE projects SET description = NULL, description_by = 'cleared'");
    expect(() => run("UPDATE projects SET description = 'b', description_by = 'claude'")).toThrow();
    run("UPDATE projects SET description_by = 'empty'");
    run("UPDATE projects SET description = 'b', description_by = 'claude'");
  });

  it('allows "Claude found this unrealistic", but no cost without an author', () => {
    run("UPDATE projects SET diy_eur = NULL, diy_by = 'claude'");
    expect(() => run("UPDATE projects SET diy_eur = 5, diy_by = 'empty'")).toThrow();
    expect(() => run("UPDATE projects SET contractor_eur = NULL, contractor_by = 'person'")).toThrow();
  });
});

it('keeps house facts unique, and project facts with their project', () => {
  const add = "INSERT INTO house_facts (key, label, origin, value, unit) VALUES ('roof_area', 'Roof area', 'correction', '95', 'm²')";
  run(add);
  expect(() => run(add)).toThrow();
  run("UPDATE house_facts SET deleted_at = datetime('now')");
  run(add); // removed facts stay for undo and don't block a new one
  run("INSERT INTO project_facts (project_id, key, label, value, unit) VALUES (1, 'bin', 'Compost bin', '1', 'm³')");
  run('DELETE FROM projects');
  expect(one('SELECT COUNT(*) n FROM project_facts')).toEqual({ n: 0 });
});

it('tracks unread comments per person', () => {
  const unread = (who: string) =>
    db.prepare(`SELECT COUNT(*) FROM comments c LEFT JOIN comment_reads r ON r.project_id = c.project_id AND r.person = ?
                WHERE c.author <> ? AND c.deleted_at IS NULL AND c.id > COALESCE(r.last_read_id, 0)`).pluck().get(who, who);
  run("INSERT INTO comments (project_id, author, body) VALUES (1, 'mui', 'Ask for two quotes')");
  expect([unread('boris'), unread('mui')]).toEqual([1, 0]);
  run("INSERT INTO comment_reads VALUES (1, 'boris', 1)");
  expect(unread('boris')).toBe(0);
});

it('allows one main picture and one open job per project', () => {
  run("INSERT INTO pictures (project_id, file_key, position, is_main) VALUES (1, 'a', 1, 1)");
  expect(() => run("INSERT INTO pictures (project_id, file_key, position, is_main) VALUES (1, 'b', 2, 1)")).toThrow();
  run("INSERT INTO jobs (project_id, kind) VALUES (1, 'fill')");
  expect(() => run("INSERT INTO jobs (project_id, kind) VALUES (1, 'reestimate')")).toThrow();
  run("UPDATE jobs SET status = 'done'");
  run("INSERT INTO jobs (project_id, kind) VALUES (1, 'reestimate')");
});
