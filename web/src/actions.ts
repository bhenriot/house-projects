// Changes to projects, each with what it looks like before the server answers.
import type { Board, Comment, Person, Picture, Project, ProjectPatch, StepPatch } from '@house/shared';
import { change, getState, toast } from './store';

type Answer = { board: Board };
const edit = (id: number, how: (p: Project) => Project) => (projects: Project[]) => projects.map((p) => (p.id === id ? how(p) : p));
export const projectNow = (id: number) => getState().projects?.find((p) => p.id === id);

/** Done projects come after the numbered ones; one that comes back goes last, unless it's an undo. */
const resort = (projects: Project[]) => [...projects.filter((p) => p.status !== 'done'), ...projects.filter((p) => p.status === 'done')];

export function patchProject(id: number, patch: ProjectPatch) {
  return change<Answer>('PATCH', `/api/projects/${id}`, patch, {
    now: (projects) => {
      const { helpers, keepPlace: _, description, ...fields } = patch;
      const next = edit(id, (p) => ({
        ...p,
        ...fields,
        ...(description !== undefined && { description: description || null, descriptionBy: 'person' as const }),
        ...(patch.diyEur !== undefined && { diyBy: 'person' as const }),
        ...(patch.contractorEur !== undefined && { contractorBy: 'person' as const }),
        ...(helpers && { helpers: (['boris', 'mui', 'contractor'] as const).filter((h) => helpers[h] ?? p.helpers.includes(h)) }),
      }))(projects);
      return patch.status ? resort(next) : next;
    },
  });
}

export async function setStatus(p: Project, status: Project['status']) {
  if (status === p.status) return;
  const answer = await patchProject(p.id, { status });
  if (!answer) return;
  if (status === 'done') toast('Moved to Done', 'Undo', () => void patchProject(p.id, { status: p.status, keepPlace: true }));
  else if (p.status === 'done') toast(`Back on the board as number ${projectNow(p.id)?.number}`);
}

const place = <T extends { id: number }>(list: T[], id: number, number: number): T[] => {
  const item = list.find((x) => x.id === id);
  if (!item) return list;
  const rest = list.filter((x) => x.id !== id);
  rest.splice(number - 1, 0, item);
  return rest;
};

/** Answers the number it got, or null when it didn't work. */
export async function moveProject(id: number, number: number): Promise<number | null> {
  const now = (projects: Project[]) => {
    const numbered = projects.filter((p) => p.status !== 'done');
    return [...place(numbered, id, number), ...projects.filter((p) => p.status === 'done')];
  };
  const answer = await change<Answer>('POST', `/api/projects/${id}/move`, { number }, { now });
  return answer?.board.projects.find((p) => p.id === id)?.number ?? null;
}

/** Without dragging, so it says what happened and offers to undo it. */
export async function moveAndSay(p: Project, number: number) {
  const old = p.number;
  if (old === null || old === number) return;
  const now = await moveProject(p.id, number);
  if (now) toast(`${p.title} is now number ${now}`, 'Undo', () => void moveProject(p.id, old));
}

export async function deleteProject(p: Project) {
  const done = await change<Answer>('DELETE', `/api/projects/${p.id}`, undefined, { now: (projects) => projects.filter((x) => x.id !== p.id) });
  const title = p.title.length > 28 ? `${p.title.slice(0, 26)}…` : p.title;
  if (done) toast(`“${title}” deleted`, 'Undo', () => void change('POST', `/api/projects/${p.id}/restore`), 10_000);
}

export const attachPicture = (id: number, key: string) => change<Answer>('POST', `/api/projects/${id}/pictures`, { key });

export const movePicture = (project: number, picture: number, number: number) =>
  change<Answer>('POST', `/api/project-pictures/${picture}/move`, { number }, {
    now: edit(project, (p) => ({ ...p, pictures: place(p.pictures, picture, number) })),
  });
export const removePicture = (project: number, picture: Picture) =>
  change<Answer>('DELETE', `/api/project-pictures/${picture.id}`, undefined, {
    now: edit(project, (p) => ({ ...p, pictures: p.pictures.filter((x) => x.id !== picture.id) })),
  });
export const restorePicture = (picture: number) => change<Answer>('POST', `/api/project-pictures/${picture}/restore`);

// Steps. Ticking one leaves the list Claude's; any other change makes it a person's.
export const addStep = (project: number, text: string) => change<Answer>('POST', `/api/projects/${project}/steps`, { text });
export const patchStep = (project: number, step: number, patch: StepPatch) =>
  change<Answer>('PATCH', `/api/steps/${step}`, patch, {
    now: edit(project, (p) => ({ ...p, steps: p.steps.map((s) => (s.id === step ? { ...s, ...patch } : s)) })),
  });
export const moveStep = (project: number, step: number, number: number) =>
  change<Answer>('POST', `/api/steps/${step}/move`, { number }, {
    now: edit(project, (p) => ({ ...p, stepsBy: 'person', steps: place(p.steps, step, number) })),
  });
export async function removeStep(project: number, step: number) {
  const done = await change<Answer>('DELETE', `/api/steps/${step}`, undefined, {
    now: edit(project, (p) => ({ ...p, steps: p.steps.filter((s) => s.id !== step) })),
  });
  if (done) toast('Step deleted', 'Undo', () => void change('POST', `/api/steps/${step}/restore`));
}

// Comments. The red dot is for what the other one wrote since you last opened the project.
const lastFrom = (p: Project, me: Person) => p.comments.findLast((c) => c.author !== me)?.id ?? 0;
export const unread = (p: Project, me: Person | null) => me !== null && lastFrom(p, me) > p.read[me];
/** Silent: when it fails, the dot is still there next time. */
export function markRead(p: Project, me: Person) {
  const last = lastFrom(p, me);
  void change<Answer>('POST', `/api/projects/${p.id}/read`, { person: me, last }, {
    now: edit(p.id, (x) => ({ ...x, read: { ...x.read, [me]: Math.max(last, x.read[me]) } })),
    onError: () => true,
  });
}
export const addComment = (project: number, author: Person, text: string) =>
  change<Answer>('POST', `/api/projects/${project}/comments`, { author, text });
export const editComment = (c: Comment, text: string) => change<Answer>('PATCH', `/api/comments/${c.id}`, { author: c.author, text });
export async function removeComment(project: number, c: Comment) {
  const { author } = c;
  const done = await change<Answer>('DELETE', `/api/comments/${c.id}`, { author }, {
    now: edit(project, (p) => ({ ...p, comments: p.comments.filter((x) => x.id !== c.id) })),
  });
  if (done) toast('Comment deleted', 'Undo', () => void change('POST', `/api/comments/${c.id}/restore`, { author }));
}

/** Filling in what's empty, also what someone cleared before. */
export const askClaude = (p: Project) =>
  change<Answer>('POST', `/api/projects/${p.id}/fill`, undefined, {
    now: edit(p.id, (x) => ({ ...x, claude: { kind: 'fill', state: 'working', again: true } })),
  });
export const tryNow = (p: Project) =>
  change<Answer>('POST', `/api/projects/${p.id}/retry`, undefined, {
    now: edit(p.id, (x) => ({ ...x, claude: x.claude && { ...x.claude, state: 'working' } })),
  });
