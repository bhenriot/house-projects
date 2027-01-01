// Ordered, append-only. Never edit a shipped migration; add a new one.
export const migrations: { id: number; name: string; sql: string }[] = [
  {
    id: 1,
    name: 'init',
    sql: `
-- Who wrote a fillable field (*_by):
--   empty    nobody yet: the only state Claude may fill
--   claude   Claude's suggestion: a re-estimate may replace it
--   person   typed or edited by a person: never touched by Claude
--   cleared  a person emptied it: stays empty. "Fill in with Claude" sets it back to 'empty' first.
-- A cost that is NULL with diy_by/contractor_by = 'claude' means Claude judged it unrealistic (reason in estimates).
CREATE TABLE projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL CHECK (trim(title) <> ''),
  status TEXT NOT NULL DEFAULT 'idea' CHECK (status IN ('idea','planned','doing','done')),
  owner TEXT CHECK (owner IN ('boris','mui')),
  -- One order shared by both people. The number on the card is the rank among projects that are neither done nor
  -- deleted; a deleted or done project keeps its position so undo puts it back where it was.
  position INTEGER NOT NULL,
  description TEXT,
  description_by TEXT NOT NULL DEFAULT 'empty' CHECK (description_by IN ('empty','claude','person','cleared')),
  steps_by TEXT NOT NULL DEFAULT 'empty' CHECK (steps_by IN ('empty','claude','person','cleared')),
  -- Whole euros, VAT included.
  diy_eur INTEGER CHECK (diy_eur >= 0),
  diy_by TEXT NOT NULL DEFAULT 'empty' CHECK (diy_by IN ('empty','claude','person','cleared')),
  contractor_eur INTEGER CHECK (contractor_eur >= 0),
  contractor_by TEXT NOT NULL DEFAULT 'empty' CHECK (contractor_by IN ('empty','claude','person','cleared')),
  target_date TEXT,
  best_season TEXT CHECK (best_season IN ('spring','summer','autumn','winter')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  done_at TEXT,
  deleted_at TEXT,
  CHECK ((description IS NULL) = (description_by IN ('empty','cleared'))),
  CHECK (diy_by NOT IN ('empty','cleared') OR diy_eur IS NULL),
  CHECK (diy_by <> 'person' OR diy_eur IS NOT NULL),
  CHECK (contractor_by NOT IN ('empty','cleared') OR contractor_eur IS NULL),
  CHECK (contractor_by <> 'person' OR contractor_eur IS NOT NULL)
);
CREATE INDEX projects_order ON projects(position) WHERE deleted_at IS NULL;

-- The last line of defence for "Claude never changes something a person wrote", whatever the code above does.
CREATE TRIGGER projects_description_guard BEFORE UPDATE ON projects
WHEN NEW.description_by = 'claude' AND OLD.description_by IN ('person','cleared')
BEGIN SELECT RAISE(ABORT, 'description belongs to a person'); END;
CREATE TRIGGER projects_steps_guard BEFORE UPDATE ON projects
WHEN NEW.steps_by = 'claude' AND OLD.steps_by IN ('person','cleared')
BEGIN SELECT RAISE(ABORT, 'steps belong to a person'); END;
CREATE TRIGGER projects_diy_guard BEFORE UPDATE ON projects
WHEN NEW.diy_by = 'claude' AND OLD.diy_by IN ('person','cleared')
BEGIN SELECT RAISE(ABORT, 'DIY cost belongs to a person'); END;
CREATE TRIGGER projects_contractor_guard BEFORE UPDATE ON projects
WHEN NEW.contractor_by = 'claude' AND OLD.contractor_by IN ('person','cleared')
BEGIN SELECT RAISE(ABORT, 'contractor cost belongs to a person'); END;

CREATE TABLE pictures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  file_key TEXT NOT NULL UNIQUE,
  source_url TEXT,
  width INTEGER,
  height INTEGER,
  position INTEGER NOT NULL,
  is_main INTEGER NOT NULL DEFAULT 0 CHECK (is_main IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);
CREATE INDEX pictures_project ON pictures(project_id, position);
CREATE UNIQUE INDEX pictures_one_main ON pictures(project_id) WHERE is_main = 1 AND deleted_at IS NULL;

-- Who wrote the list as a whole is projects.steps_by. Adding, editing or removing a step makes it 'person'
-- (or 'cleared' when none are left); ticking one doesn't.
CREATE TABLE steps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  text TEXT NOT NULL CHECK (trim(text) <> ''),
  written_by TEXT NOT NULL CHECK (written_by IN ('claude','person')),
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0,1)),
  position INTEGER NOT NULL,
  person TEXT CHECK (person IN ('boris','mui','contractor')),
  due_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);
CREATE INDEX steps_project ON steps(project_id, position);
CREATE TRIGGER steps_claude_guard BEFORE INSERT ON steps
WHEN NEW.written_by = 'claude' AND (SELECT steps_by FROM projects WHERE id = NEW.project_id) <> 'claude'
BEGIN SELECT RAISE(ABORT, 'steps belong to a person'); END;

-- People involved in a project. Only the contractor can have another label.
CREATE TABLE people (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  who TEXT NOT NULL CHECK (who IN ('boris','mui','contractor')),
  label TEXT CHECK (label IS NULL OR who = 'contractor'),
  PRIMARY KEY (project_id, who)
);

CREATE TABLE comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  author TEXT NOT NULL CHECK (author IN ('boris','mui')),
  body TEXT NOT NULL CHECK (trim(body) <> ''),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  edited_at TEXT,
  deleted_at TEXT
);
CREATE INDEX comments_project ON comments(project_id, id);

-- Unread for a person: a comment by the other one, not deleted, with an id above last_read_id. The app sends the
-- newest id it showed, so a comment that arrives meanwhile stays unread.
CREATE TABLE comment_reads (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  person TEXT NOT NULL CHECK (person IN ('boris','mui')),
  last_read_id INTEGER NOT NULL,
  PRIMARY KEY (project_id, person)
);

-- Every estimate Claude made, kept as it came. The newest one holds the assumptions and sources on screen, and the
-- figure to show beside a cost someone typed.
CREATE TABLE estimates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  diy_eur INTEGER,
  diy_note TEXT NOT NULL,
  contractor_eur INTEGER,
  contractor_note TEXT NOT NULL,
  assumptions_json TEXT NOT NULL CHECK (json_valid(assumptions_json)),
  sources_json TEXT NOT NULL CHECK (json_valid(sources_json)),
  usage_json TEXT CHECK (usage_json IS NULL OR json_valid(usage_json)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX estimates_project ON estimates(project_id, id);

-- About the house, used in every estimate: answers to the questions in Settings, and corrected guesses.
CREATE TABLE house_facts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  label TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('question','correction')),
  value TEXT,
  unit TEXT,
  own_words TEXT,
  skipped INTEGER NOT NULL DEFAULT 0 CHECK (skipped IN (0,1)),
  from_project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT,
  CHECK (skipped = 1 OR value IS NOT NULL OR own_words IS NOT NULL)
);
CREATE UNIQUE INDEX house_facts_key ON house_facts(key) WHERE deleted_at IS NULL;

-- Corrected guesses that are only about one project ("compost bin: 1 m³"). Never used for another project.
CREATE TABLE project_facts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  label TEXT NOT NULL,
  value TEXT NOT NULL,
  unit TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (project_id, key)
);

-- waiting = Claude's usage limit was reached: try again after run_after.
CREATE TABLE jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('fill','reestimate')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','waiting','done','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  run_after TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT
);
CREATE UNIQUE INDEX jobs_one_open ON jobs(project_id) WHERE status IN ('queued','running','waiting');
`,
  },
  {
    id: 2,
    name: 'contractor label without being involved',
    sql: `
-- The contractor's label also names the cost box, so it must survive when the contractor isn't involved.
ALTER TABLE people ADD COLUMN involved INTEGER NOT NULL DEFAULT 1 CHECK (involved IN (0,1));
`,
  },
  {
    id: 3,
    name: 'pictures sent before their project exists',
    sql: `
CREATE TABLE staged_pictures (
  file_key TEXT PRIMARY KEY,
  source_url TEXT,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`,
  },
  {
    id: 4,
    name: 'estimates by Claude',
    sql: `
-- Costs in estimates are as Claude worked them out. Only what goes into projects is rounded up, so a re-estimate
-- never starts from a rounded figure and nothing is rounded up twice.
ALTER TABLE estimates ADD COLUMN kind TEXT NOT NULL DEFAULT 'fill' CHECK (kind IN ('fill','reestimate'));
-- How often a usage limit stopped this job. Not the same as failing (attempts).
ALTER TABLE jobs ADD COLUMN waits INTEGER NOT NULL DEFAULT 0;
`,
  },
  {
    id: 5,
    name: 'guesses and corrections',
    sql: `
-- The facts Claude was given, to tell which corrections the costs don't use yet.
ALTER TABLE estimates ADD COLUMN facts_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(facts_json));
-- 0 when it only filled in a description or steps: then an older estimate is still the one behind the costs.
ALTER TABLE estimates ADD COLUMN for_costs INTEGER NOT NULL DEFAULT 1 CHECK (for_costs IN (0,1));
-- Claude's new figure, rounded up, beside one a person typed. Empty once they chose.
ALTER TABLE estimates ADD COLUMN diy_offer INTEGER;
ALTER TABLE estimates ADD COLUMN contractor_offer INTEGER;
`,
  },
];
