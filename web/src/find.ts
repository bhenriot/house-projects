// Searching, filtering and sorting the board. All on the device: it has every project anyway, also offline.
import type { Person, Project, ProjectStatus } from '@house/shared';

export interface Find {
  q: string;
  status: Exclude<ProjectStatus, 'done'> | null;
  owner: Person | 'nobody' | null;
  sort: 'mine' | 'cost' | 'newest';
}
export const ALL: Find = { q: '', status: null, owner: null, sort: 'mine' };

/** Why dragging is off. Null when everything shows in our own order. */
export function offBecause(f: Find): string | null {
  if (f.q.trim()) return 'you search';
  if (f.status || f.owner) return 'a filter is on';
  return f.sort === 'mine' ? null : 'the order isn’t yours';
}

/** Without accents and capitals, and exactly as long, so places in it are places in the text. */
const plain = (text: string) => Array.from({ length: text.length }, (_, i) => text[i]!.normalize('NFD')[0]!.toLowerCase()[0]!).join('');

/** Where a search was found, when that isn't the title. */
export interface Hit {
  field: 'Description' | 'Step' | 'Comment';
  before: string;
  match: string;
  after: string;
}

/** Undefined when it isn't there, null when it's in the title. */
export function hitIn(p: Project, query: string): Hit | null | undefined {
  const q = plain(query.trim().replace(/\s+/g, ' '));
  if (!q || plain(p.title).includes(q)) return null;
  const places = [
    ['Description', p.description ?? ''] as const,
    ...p.steps.map((s) => ['Step', s.text] as const),
    ...p.comments.map((c) => ['Comment', c.text] as const),
  ];
  for (const [field, raw] of places) {
    const text = raw.replace(/\s/g, ' ');
    const at = plain(text).indexOf(q);
    if (at < 0) continue;
    // About 22 letters on both sides, cut between words.
    const end = at + q.length;
    const from = at < 24 ? 0 : text.indexOf(' ', at - 22) + 1;
    const space = text.indexOf(' ', end + 22);
    const to = space < 0 ? text.length : space;
    return {
      field,
      before: (from ? '…' : '') + text.slice(from, at),
      match: text.slice(at, end),
      after: text.slice(end, to) + (to < text.length ? '…' : ''),
    };
  }
  return undefined;
}

const cost = (p: Project) => Math.min(p.diyEur ?? Infinity, p.contractorEur ?? Infinity);

export function search(projects: Project[], f: Find): { project: Project; hit: Hit | null }[] {
  const found = projects.flatMap((project) => {
    if (f.status && project.status !== f.status) return [];
    if (f.owner && (project.owner ?? 'nobody') !== f.owner) return [];
    const hit = hitIn(project, f.q);
    return hit === undefined ? [] : [{ project, hit }];
  });
  if (f.sort === 'newest') found.sort((a, b) => b.project.id - a.project.id);
  if (f.sort === 'cost')
    found.sort((a, b) => {
      const [x, y] = [cost(a.project), cost(b.project)];
      return x === y ? 0 : x - y;
    });
  return found;
}
