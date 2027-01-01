// What the project page says about Claude's work.
import type { Project } from '@house/shared';
import { askClaude, tryNow } from './actions';
import { Icon } from './ui';

const isOpen = (by: Project['diyBy']) => by === 'empty' || by === 'cleared';

/** Under the description: busy, later, or a button when something is empty. */
export function ClaudeNote({ project: p }: { project: Project }) {
  const { claude } = p;
  if (claude?.state === 'working')
    return claude.kind === 'fill' ? (
      <p className="by wt run" style={{ marginTop: 8 }}>
        <Icon name="clock" />
        Claude is filling in what’s empty. You can carry on.
      </p>
    ) : null;
  if (claude)
    return (
      <div className="ask">
        <b>Estimate later.</b> {claude.state === 'limit' ? 'Claude has reached its limit for now.' : 'Claude couldn’t finish this one.'}
        {claude.again && ' It tries again by itself.'}
        <div className="bts">
          <button type="button" className="go" onClick={() => void tryNow(p)}>
            Try now
          </button>
        </div>
      </div>
    );
  if (p.status === 'done' || ![p.descriptionBy, p.stepsBy, p.diyBy, p.contractorBy].some(isOpen)) return null;
  return (
    <button type="button" className="in" onClick={() => void askClaude(p)}>
      Fill in with Claude
    </button>
  );
}
