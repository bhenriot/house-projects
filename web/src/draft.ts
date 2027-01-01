// The project being added. Kept on the device until it's saved, so closing the screen, or the iPhone closing the
// app while the camera is open, loses nothing.
import type { Helper, Person, ProjectStatus, Season } from '@house/shared';
import { useSyncExternalStore } from 'react';
import { pictureUrl, sendPicture } from './pictures';

export interface DraftPicture {
  id: string;
  /** Null while it's being sent. */
  key: string | null;
  preview: string;
}
export interface Draft {
  title: string;
  pictures: DraftPicture[];
  more: boolean;
  description: string;
  status: ProjectStatus;
  owner: Person | null;
  helpers: Helper[];
  contractorLabel: string;
  steps: { id: string; text: string }[];
  /** Typed, not added yet. */
  nextStep: string;
  diy: string;
  contractor: string;
  targetDate: string | null;
  bestSeason: Season | null;
}
const blank = (): Draft => ({
  title: '', pictures: [], more: false, description: '', status: 'idea', owner: null, helpers: [], contractorLabel: 'Contractor',
  steps: [], nextStep: '', diy: '', contractor: '', targetDate: null, bestSeason: null,
});

const KEY = 'house-projects:draft';
/** The server removes unused pictures after 7 days. */
const PICTURES_LAST_MS = 6 * 24 * 3600 * 1000;

function load(): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { at: number; draft: Draft } | null;
    if (!saved) return blank();
    const draft = { ...blank(), ...saved.draft };
    return Date.now() - saved.at > PICTURES_LAST_MS ? { ...draft, pictures: [] } : draft;
  } catch {
    return blank();
  }
}

let draft = load();
/** Works without https too, unlike crypto.randomUUID. */
export const newId = () => `${Date.now()}-${Math.random()}`;

const sending = new Set<Promise<unknown>>();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useDraft = () => useSyncExternalStore(subscribe, () => draft);
export const getDraft = () => draft;

export function setDraft(change: Partial<Draft> | ((d: Draft) => Partial<Draft>)) {
  draft = { ...draft, ...(typeof change === 'function' ? change(draft) : change) };
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), draft: { ...draft, pictures: draft.pictures.filter((p) => p.key) } }));
  } catch {
    // private browsing: it lasts as long as the page
  }
  listeners.forEach((l) => l());
}
export const clearDraft = () => {
  setDraft(blank());
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing was kept either
  }
};

export const addStaged = (key: string) =>
  setDraft((d) => ({ pictures: [...d.pictures, { id: key, key, preview: pictureUrl(key, 'card') }] }));

export function addFiles(files: File[]) {
  for (const file of files) {
    const id = newId();
    setDraft((d) => ({ pictures: [...d.pictures, { id, key: null, preview: URL.createObjectURL(file) }] }));
    const job = sendPicture(file).then((sent) =>
      setDraft((d) => ({
        pictures: d.pictures.flatMap((p) => (p.id !== id ? [p] : sent ? [{ ...p, key: sent.key, preview: pictureUrl(sent.key, 'card') }] : [])),
      })),
    );
    sending.add(job);
    void job.finally(() => sending.delete(job));
  }
}
export const picturesSent = () => Promise.all(sending);
