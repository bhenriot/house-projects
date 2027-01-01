import type { Project } from '@house/shared';
import { budget, STATUS } from './format';
import { pictureUrl } from './pictures';
import { open } from './router';
import { House, Icon, Status } from './ui';

export function Card({ project: p }: { project: Project }) {
  const money = budget(p);
  const label = `${p.number ? `${p.number}. ` : ''}${p.title}. ${STATUS[p.status]}. ${money || 'No budget'}`;
  return (
    <li className={`card ${p.number ? '' : 'done'}`} data-id={p.id}>
      <div className="pic">
        {p.pictures[0] ? <img src={pictureUrl(p.pictures[0].key, 'card')} alt="" draggable={false} /> : <House />}
        <span className="plate">{p.number ?? <Icon name="ok" />}</span>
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
        <button type="button" className="go" onClick={() => open('/new')}>
          <Icon name="add" />
          Add project
        </button>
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
