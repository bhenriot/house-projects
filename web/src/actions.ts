// Changes to projects, each with what it looks like before the server answers.
import type { Board, Picture, Project, ProjectPatch } from '@house/shared';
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

export async function deleteProject(p: Project) {
  const done = await change<Answer>('DELETE', `/api/projects/${p.id}`, undefined, { now: (projects) => projects.filter((x) => x.id !== p.id) });
  const title = p.title.length > 28 ? `${p.title.slice(0, 26)}…` : p.title;
  if (done) toast(`“${title}” deleted`, 'Undo', () => void change('POST', `/api/projects/${p.id}/restore`), 10_000);
}

export const attachPicture = (id: number, key: string) => change<Answer>('POST', `/api/projects/${id}/pictures`, { key });

const place = <T extends { id: number }>(list: T[], id: number, number: number): T[] => {
  const item = list.find((x) => x.id === id);
  if (!item) return list;
  const rest = list.filter((x) => x.id !== id);
  rest.splice(number - 1, 0, item);
  return rest;
};

export const movePicture = (project: number, picture: number, number: number) =>
  change<Answer>('POST', `/api/project-pictures/${picture}/move`, { number }, {
    now: edit(project, (p) => ({ ...p, pictures: place(p.pictures, picture, number) })),
  });
export const removePicture = (project: number, picture: Picture) =>
  change<Answer>('DELETE', `/api/project-pictures/${picture.id}`, undefined, {
    now: edit(project, (p) => ({ ...p, pictures: p.pictures.filter((x) => x.id !== picture.id) })),
  });
export const restorePicture = (picture: number) => change<Answer>('POST', `/api/project-pictures/${picture}/restore`);
