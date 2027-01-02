// Searching and filtering the board. All on the device: it has every project anyway, also offline.
import type { Person, Project } from '@house/shared';

export type Owner = Person | 'nobody';
export const OWNERS: readonly Owner[] = ['boris', 'mui', 'nobody'];

export interface Find {
  q: string;
  /** Whose projects show. */
  owners: readonly Owner[];
}
export const ALL: Find = { q: '', owners: OWNERS };

/** Why dragging is off. Null when everything shows. */
export function offBecause(f: Find): string | null {
  if (f.q.trim()) return 'you search';
  return f.owners.length < OWNERS.length ? 'some are hidden' : null;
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

export const search = (projects: Project[], f: Find): { project: Project; hit: Hit | null }[] =>
  projects.flatMap((project) => {
    if (!f.owners.includes(project.owner ?? 'nobody')) return [];
    const hit = hitIn(project, f.q);
    return hit === undefined ? [] : [{ project, hit }];
  });
