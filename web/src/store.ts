// What the app knows: the board from the server, changes still on their way, and who is using this device.
import { type Board, Person, type Project } from '@house/shared';
import { useSyncExternalStore } from 'react';

type Change = (projects: Project[]) => Project[];

interface State {
  /** Null until the first answer. */
  projects: Project[] | null;
  /** The first load didn't work. */
  failed: boolean;
  offline: boolean;
  me: Person | null;
  toast: Toast | null;
}
export interface Toast {
  id: number;
  text: string;
  button?: string;
  onClick?: () => void;
}

const ME = 'house-projects:me';
function savedMe(): Person | null {
  try {
    return Person.safeParse(localStorage.getItem(ME)).data ?? null;
  } catch {
    return null;
  }
}

let state: State = { projects: null, failed: false, offline: !navigator.onLine, me: savedMe(), toast: null };
const listeners = new Set<() => void>();
function set(next: Partial<State>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const getState = () => state;
export const useStore = <T>(pick: (s: State) => T): T => useSyncExternalStore(subscribe, () => pick(state));

// ---------- the board ----------

let server: Board | null = null;
/** Changes shown before the server has confirmed them. */
const pending = new Set<Change>();
let holds = 0;

const renumber = (projects: Project[]) => {
  let n = 0;
  return projects.map((p) => {
    const number = p.status === 'done' ? null : ++n;
    return p.number === number ? p : { ...p, number };
  });
};

function show() {
  if (!server || holds) return;
  let projects = server.projects;
  for (const change of pending) projects = renumber(change(projects));
  set({ projects, failed: false });
}

function accept(board: Board) {
  if (server && board.rev < server.rev) return;
  server = board;
  show();
}

/** Keeps the screen still during a drag. Call the answer when it's over. */
export function hold(): () => void {
  holds++;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    holds--;
    show();
  };
}

// ---------- talking to the server ----------

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export async function api<T>(method: string, url: string, body?: unknown, timeoutMs = 20_000): Promise<T> {
  const file = body instanceof Blob;
  const json = body === undefined || file ? undefined : JSON.stringify(body);
  const res = await fetch(url, {
    method,
    headers: file ? { 'Content-Type': body.type || 'application/octet-stream' } : json ? { 'Content-Type': 'application/json' } : {},
    body: file ? body : json,
    signal: AbortSignal.timeout(timeoutMs),
    // Lets a last change through when the app is closed right after typing it.
    keepalive: method !== 'GET' && !file && (json?.length ?? 0) < 20_000,
  });
  if (!res.ok) throw new ApiError(res.status, ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? 'unknown');
  return (await res.json()) as T;
}

export async function refresh(): Promise<void> {
  if (pending.size) return; // the answer to the change brings the newest board anyway
  try {
    accept(await api<Board>('GET', '/api/projects'));
  } catch {
    if (!server) set({ failed: true });
  }
}

/** True, with a message, when nothing can be changed. */
export function blockedOffline(): boolean {
  if (state.offline) toast('You’re offline, so this can’t be saved.');
  return state.offline;
}

let queue: Promise<unknown> = Promise.resolve();

interface Options {
  /** What the change will look like, shown at once. */
  now?: Change;
  /** Given the server's refusal. Answer true when it has been dealt with. */
  onError?: (e: unknown) => boolean;
}

/**
 * Sends a change, one after the other so they arrive in the order they were made. Answers null when it failed;
 * by then the person has been told and can try again.
 */
export function change<T extends { board: Board }>(method: string, url: string, body?: unknown, { now = (p) => p, onError }: Options = {}): Promise<T | null> {
  if (blockedOffline()) return Promise.resolve(null);
  pending.add(now);
  show();
  const result = queue.then(async () => {
    try {
      const answer = await api<T>(method, url, body);
      pending.delete(now);
      accept(answer.board);
      show();
      return answer;
    } catch (e) {
      pending.delete(now);
      show();
      if (onError?.(e)) return null;
      if (e instanceof ApiError && e.status === 404) void refresh(); // the other person deleted it
      if (!blockedOffline()) toast('That didn’t save. Try again.', 'Try again', () => void change(method, url, body, { now, onError }));
      return null;
    }
  });
  queue = result;
  return result;
}

// ---------- this device ----------

export function setMe(me: Person) {
  try {
    localStorage.setItem(ME, me);
  } catch {
    // private browsing: asked again next time
  }
  set({ me });
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toastId = 0;
/** One message at a time. 7 seconds with a button, 4 without; `ms` 0 stays until the next one. */
export function toast(text: string, button?: string, onClick?: () => void, ms = button ? 7000 : 4000) {
  clearTimeout(toastTimer);
  const id = ++toastId;
  set({ toast: { id, text, button, onClick } });
  if (ms) toastTimer = setTimeout(() => clearToast(id), ms);
}
export function clearToast(id = toastId) {
  if (state.toast?.id === id) set({ toast: null });
}

/** Keeps the board fresh and knows about the connection. Call once. */
export function startStore(): () => void {
  const visible = () => document.visibilityState === 'visible' && void refresh();
  const online = () => {
    set({ offline: !navigator.onLine });
    if (navigator.onLine) void refresh();
  };
  void refresh();
  document.addEventListener('visibilitychange', visible);
  addEventListener('pageshow', visible);
  addEventListener('focus', visible);
  addEventListener('online', online);
  addEventListener('offline', online);
  return () => {
    document.removeEventListener('visibilitychange', visible);
    removeEventListener('pageshow', visible);
    removeEventListener('focus', visible);
    removeEventListener('online', online);
    removeEventListener('offline', online);
  };
}
