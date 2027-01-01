import type { Project } from '@house/shared';
import { useRef } from 'react';
import { moveProject, unread } from './actions';
import { useCardDrag } from './cardDrag';
import { budget, STATUS } from './format';
import { pictureUrl } from './pictures';
import { open } from './router';
import { useStore } from './store';
import { House, Icon, say, Status } from './ui';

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

function Card({ project: p, count, hole }: { project: Project; count: number; hole: boolean }) {
  const money = budget(p);
  const dot = useStore((s) => unread(p, s.me));
  const label = `${p.number ? `${p.number}. ` : ''}${p.title}. ${STATUS[p.status]}. ${money || 'No budget'}${dot ? '. New comment' : ''}`;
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
        {money ? <b>{money}</b> : <span className="wt">No budget</span>}
      </p>
      <MoveButtons project={p} count={count} />
    </li>
  );
}

export function Board({ projects }: { projects: Project[] }) {
  const grid = useRef<HTMLOListElement>(null);
  const numbered = projects.filter((p) => p.number !== null);
  const drag = useCardDrag(
    grid,
    numbered.map((p) => p.id),
    (id, number) => void moveProject(id, number),
  );
  const shown = drag
    ? [
        ...drag.order.flatMap((id, i) => {
          const p = numbered.find((x) => x.id === id);
          return p ? { ...p, number: i + 1 } : [];
        }),
        ...projects.filter((p) => p.number === null),
      ]
    : projects;
  return (
    <>
      <ol className="grid" ref={grid} hidden={!projects.length}>
        {shown.map((p) => (
          <Card key={p.id} project={p} count={numbered.length} hole={p.id === drag?.id} />
        ))}
      </ol>
      {!projects.length && (
        <div className="none">
          <House />
          <h2>No projects yet</h2>
          <p>Add the first thing you want to do in the house. A title is enough.</p>
          <button type="button" className="go" onClick={() => open('/new')}>
            <Icon name="add" />
            Add project
          </button>
        </div>
      )}
    </>
  );
}
