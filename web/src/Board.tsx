import type { Project } from '@house/shared';
import { useRef, useState } from 'react';
import { moveProject, unread } from './actions';
import { useCardDrag } from './cardDrag';
import { ALL, type Find, type Hit, offBecause, search } from './find';
import { budget, PEOPLE, STATUS } from './format';
import { pictureUrl } from './pictures';
import { open } from './router';
import { useStore } from './store';
import { Chip, House, Icon, say, Status } from './ui';

/** For VoiceOver and the like, which can't drag. */
function MoveButtons({ project: p, count }: { project: Project; count: number }) {
  const { number } = p;
  if (number === null) return null;
  const move = async (to: number) => {
    const now = await moveProject(p.id, to);
    if (now) say(`${p.title} is now number ${now}`);
  };
  return (
    <span className="vh">
      {number > 1 && (
        <button type="button" tabIndex={-1} onClick={() => void move(number - 1)}>
          Move “{p.title}” up
        </button>
      )}
      {number < count && (
        <button type="button" tabIndex={-1} onClick={() => void move(number + 1)}>
          Move “{p.title}” down
        </button>
      )}
    </span>
  );
}

/** Where the budget goes when there is none. */
export function NoBudget({ project: { claude } }: { project: Project }) {
  if (claude?.state === 'working')
    return (
      <span className="wt run">
        <Icon name="clock" />
        Estimating
      </span>
    );
  return <span className="wt">{claude ? 'Estimate later' : 'No budget'}</span>;
}

/** `count`: how many it can be moved among, 0 when moving is off. */
function Card({ project: p, count = 0, hole, hit }: { project: Project; count?: number; hole?: boolean; hit?: Hit | null }) {
  const money = budget(p);
  const dot = useStore((s) => unread(p, s.me));
  const label = `${p.number ? `${p.number}. ` : ''}${p.title}. ${STATUS[p.status]}. ${money || (!p.claude ? 'No budget' : p.claude.state === 'working' ? 'Estimating' : 'Estimate later')}${dot ? '. New comment' : ''}`;
  return (
    <li className={`card ${p.number ? '' : 'done'} ${hole ? 'hole' : ''}`} data-id={p.id}>
      <div className="pic">
        {p.pictures[0] ? <img src={pictureUrl(p.pictures[0].key, 'card')} alt="" draggable={false} /> : <House />}
        <span className="plate">{p.number ?? <Icon name="ok" />}</span>
        {dot && <span className="dot" />}
      </div>
      <h2>
        <button type="button" aria-label={label} onClick={() => open(`/project/${p.id}`)}>
          <span>{p.title}</span>
        </button>
      </h2>
      <p className="meta">
        <Status status={p.status} />
        {money ? <b>{money}</b> : <NoBudget project={p} />}
      </p>
      {hit && (
        <p className="hit">
          {hit.field}: “{hit.before}
          <mark>{hit.match}</mark>
          {hit.after}”
        </p>
      )}
      {count > 0 && <MoveButtons project={p} count={count} />}
    </li>
  );
}

function Choice<T>({ label, options, value, onPick }: { label: string; options: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="fr" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="chs">
        {options.map(([v, text]) => (
          <Chip key={text} on={v === value} onClick={() => onPick(v)}>
            {text}
          </Chip>
        ))}
      </div>
    </div>
  );
}

const Filters = ({ find, onFind }: { find: Find; onFind: (f: Partial<Find>) => void }) => (
  <>
    <Choice<Find['status']>
      label="Status"
      options={[[null, 'Any'], ['idea', STATUS.idea], ['planned', STATUS.planned], ['doing', STATUS.doing]]}
      value={find.status}
      onPick={(status) => onFind({ status })}
    />
    <Choice<Find['owner']>
      label="Owner"
      options={[[null, 'Anyone'], ['boris', PEOPLE.boris], ['mui', PEOPLE.mui], ['nobody', 'Nobody']]}
      value={find.owner}
      onPick={(owner) => onFind({ owner })}
    />
    <Choice<Find['sort']>
      label="Sort"
      options={[['mine', 'My order'], ['cost', 'Cost'], ['newest', 'Newest']]}
      value={find.sort}
      onPick={(sort) => onFind({ sort })}
    />
  </>
);

/** Everything that isn't done. `filters`: the choices are open. */
export function Board({ projects, find, filters, onFind }: { projects: Project[]; find: Find; filters: boolean; onFind: (f: Partial<Find>) => void }) {
  const grid = useRef<HTMLOListElement>(null);
  const [bumps, setBumps] = useState(0);
  const why = offBecause(find);
  const found = search(projects, find);
  const reason = why && `${found.length === projects.length ? '' : `${found.length} of ${projects.length} shown. `}Dragging is off while ${why}.`;
  const drag = useCardDrag(
    grid,
    projects.map((p) => p.id),
    (id, number) => void moveProject(id, number),
    reason
      ? () => {
          setBumps((n) => n + 1);
          say(reason);
        }
      : null,
  );
  const shown = drag
    ? drag.order.flatMap((id, i) => {
        const p = projects.find((x) => x.id === id);
        return p ? [{ project: { ...p, number: i + 1 }, hit: null }] : [];
      })
    : found;
  return (
    <>
      <div id="bar">
        {filters && <Filters find={find} onFind={onFind} />}
        {reason && (
          <div className={`say ${bumps ? 'bump' : ''}`} key={bumps}>
            <span>{reason}</span>
            <button type="button" onClick={() => onFind(ALL)}>
              Clear
            </button>
          </div>
        )}
      </div>
      <ol className="grid" ref={grid} hidden={!shown.length}>
        {shown.map(({ project, hit }) => (
          <Card key={project.id} project={project} count={why ? 0 : projects.length} hole={project.id === drag?.id} hit={hit} />
        ))}
      </ol>
      {!shown.length &&
        (projects.length ? (
          <div className="none">
            <h2>Nothing found</h2>
            <p>Try another word, or clear the filters.</p>
          </div>
        ) : (
          <div className="none">
            <House />
            <h2>No projects yet</h2>
            <p>Add the first thing you want to do in the house. A title is enough.</p>
            <button type="button" className="go" onClick={() => open('/new')}>
              <Icon name="add" />
              Add project
            </button>
          </div>
        ))}
    </>
  );
}

export const DoneBoard = ({ projects }: { projects: Project[] }) =>
  projects.length ? (
    <>
      <p className="tip">To bring one back, open it and change its status.</p>
      <ol className="grid">
        {projects.map((p) => (
          <Card key={p.id} project={p} />
        ))}
      </ol>
    </>
  ) : (
    <div className="none">
      <h2>Nothing finished yet</h2>
      <p>Projects you mark as Done move here.</p>
    </div>
  );
