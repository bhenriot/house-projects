// The six real projects with the prototype's photos, for development and tests. Statuses, costs and texts are made up.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NewProject } from '@house/shared';
import { createProject } from '../src/board/projects.js';
import type { DB } from '../src/db/index.js';
import { attachPictures, pictureStore } from '../src/pictures/store.js';

const photo = (name: string) => fs.readFileSync(fileURLToPath(new URL(`../../design/d3/${name}.jpg`, import.meta.url)));

/** `claude`: the fields that should look like Claude's suggestions. `done`: how many steps are ticked. */
type Seed = Omit<NewProject, 'pictures'> & { photos: string[]; claude: ('description' | 'steps' | 'diy' | 'contractor')[]; done?: number };

const SIX: Seed[] = [
  {
    title: 'House Roof Insulation', status: 'planned', owner: 'boris', helpers: { mui: true, contractor: true }, contractorLabel: 'Roofer', photos: ['roof', 'tiles', 'wool'],
    description: 'The bedrooms under the roof are too hot in July and cold in January. Insulate between the rafters, then close it in so the attic can be used for storage.',
    steps: [
      'Clear out the attic', 'Check the beams for damp and woodworm', 'Measure the space between the rafters', 'Choose wood fibre or glass wool',
      'Lay the insulation between the rafters', 'Fit the vapour barrier and tape the joints', 'Close it all in with plasterboard',
    ],
    done: 2, diyEur: 4000, contractorEur: 9000, bestSeason: 'autumn', claude: ['description', 'diy', 'contractor'],
  },
  {
    title: 'Extend house for Laundry room', photos: [], description: 'A small room off the kitchen for the washing machine, a sink and shelves.',
    steps: ['Decide where the door goes', 'Draw the room to scale', 'Choose the floor and the walls'], contractorEur: 35000, claude: ['description', 'steps', 'contractor'],
  },
  {
    title: 'Fix Kitchen drawers', status: 'doing', owner: 'boris', photos: ['drawers'], description: 'Two drawers stick and one runner is broken.',
    steps: ['Measure the runners', 'Buy new runners', 'Fit them and adjust the fronts'], done: 1, diyEur: 80, contractorEur: 300, claude: ['diy', 'contractor'],
  },
  {
    title: 'Create a Compost system', status: 'planned', owner: 'mui', photos: ['compost'], description: 'A wooden bin near the kitchen door, with a second one for leaves.',
    steps: ['Pick a shaded spot', 'Build or buy the bin'], diyEur: 120, claude: ['description', 'steps', 'diy'],
  },
  {
    title: 'Reorganize the Kitchen Pantry', owner: 'mui', photos: ['pantry'], description: 'Clear jars, labels, and the things we use every day at eye level.',
    steps: ['Empty the shelves', 'Throw out what’s old', 'Buy jars'], diyEur: 150, claude: ['diy'],
  },
  {
    title: 'Design the front door', photos: ['door'], description: 'Keep the stone frame. Choose the colour, the glass and the handle.',
    steps: ['Collect pictures of doors we like', 'Measure the opening'], diyEur: 1000, contractorEur: 3000, claude: ['description', 'steps', 'diy', 'contractor'],
  },
];

export async function seedSix(db: DB, dataDir: string): Promise<void> {
  const store = pictureStore(db, dataDir);
  for (const { photos, claude, done = 0, ...fields } of SIX) {
    const id = createProject(db, NewProject.parse(fields));
    const keys: string[] = [];
    for (const name of photos) keys.push((await store.add(photo(name), null)).key);
    attachPictures(db, id, keys);
    // 'empty' first: the database refuses to let Claude take over something a person wrote.
    for (const field of claude) {
      const column = { description: 'description', steps: null, diy: 'diy_eur', contractor: 'contractor_eur' }[field];
      const value = column && db.prepare(`SELECT ${column} FROM projects WHERE id = ?`).pluck().get(id);
      db.prepare(`UPDATE projects SET ${field}_by = 'empty'${column ? `, ${column} = NULL` : ''} WHERE id = ?`).run(id);
      db.prepare(`UPDATE projects SET ${field}_by = 'claude'${column ? `, ${column} = ?` : ''} WHERE id = ?`).run(...(column ? [value, id] : [id]));
    }
    db.prepare('UPDATE steps SET done = 1 WHERE project_id = ? AND position <= ?').run(id, done);
  }
  db.prepare("UPDATE steps SET person = 'boris', due_date = '2027-01-15' WHERE text LIKE 'Measure the space%'").run();
}
