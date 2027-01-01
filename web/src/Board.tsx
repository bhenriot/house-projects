import type { Project } from '@house/shared';
import { budget, STATUS } from './format';
import { House, Icon, Status } from './ui';

const pictureUrl = (key: string, size: 'card' | 'full') => `/api/pictures/${key}/${size}`;

export function Card({ project: p }: { project: Project }) {
  const money = budget(p);
  const label = `${p.number ? `${p.number}. ` : ''}${p.title}. ${STATUS[p.status]}. ${money || 'No budget'}`;
  return (
    <li className={`card ${p.number ? '' : 'done'}`} data-id={p.id} aria-label={label}>
      <div className="pic">
        {p.pictures[0] ? <img src={pictureUrl(p.pictures[0].key, 'card')} alt="" draggable={false} /> : <House />}
        <span className="plate">{p.number ?? <Icon name="ok" />}</span>
      </div>
      <h2>
        <span>{p.title}</span>
      </h2>
      <p className="meta">
        <Status status={p.status} />
        {money ? <b>{money}</b> : <span className="wt">No budget</span>}
      </p>
    </li>
  );
}

export function Board({ projects }: { projects: Project[] }) {
  if (!projects.length)
    return (
      <div className="none">
        <House />
        <h2>No projects yet</h2>
        <p>Add the first thing you want to do in the house. A title is enough.</p>
      </div>
    );
  return (
    <ol className="grid">
      {projects.map((p) => (
        <Card key={p.id} project={p} />
      ))}
    </ol>
  );
}
