// What the app knows: the board from the server, changes still on their way, and who is using this device.
import { type Board, type House, Person, type Project } from '@house/shared';
import { useEffect, useSyncExternalStore } from 'react';
import { keepCards, saveBoard, savedBoard } from './offline';

type Change = (projects: Project[]) => Project[];

interface State {
  /** Null until the first answer. */
  projects: Project[] | null;
  /** The first load didn't work. */
  failed: boolean;
  /** No connection, or the server doesn't answer. Look, but don't change. */
  offline: boolean;
  house: House;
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

let state: State = { projects: null, failed: false, offline: !navigator.onLine, house: { answers: {}, facts: [] }, me: savedMe(), toast: null };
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
  set({ projects, house: server.house, failed: false });
}

function accept(board: Board) {
  if (server && board.rev <= server.rev) return; // old news, or none
  server = board;
  show();
  saveBoard(board);
  void keepCards(board).catch(() => {});
}

/** The board as this device last saw it, only for when the server can't be reached. */
function showSaved() {
  const saved = server ? null : savedBoard();
  if (!saved) return;
  server = { ...saved, rev: 0 }; // anything from the server is newer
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

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
let refreshing: Promise<void> | null = null;

/** Gets the newest board. If that doesn't work, shows what this device has and stops editing until it does. */
export function refresh(): Promise<void> {
  refreshing ??= load().finally(() => (refreshing = null));
  return refreshing;
}
async function load() {
  if (pending.size) return; // the answer to the change brings the newest board anyway
  // Away from home an address can take long to fail. Don't leave the first screen empty meanwhile.
  const slow = setTimeout(() => {
    showSaved();
    if (server) set({ offline: true });
  }, 3000);
  if (server) clearTimeout(slow);
  for (const last of [false, true]) {
    try {
      accept(await api<Board>('GET', '/api/projects', undefined, 8000));
      clearTimeout(slow);
      set({ offline: !navigator.onLine });
      return;
    } catch {
      // A phone that just woke up often fails once before its connection is back.
      if (!last && navigator.onLine) await pause(1500);
    }
  }
  clearTimeout(slow);
  showSaved();
  set(server ? { offline: true } : { failed: true });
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
      // 404: the other person deleted it. No answer at all: find out whether the server can be reached.
      if (!(e instanceof ApiError) || e.status === 404) void refresh();
      if (!blockedOffline()) toast('That didn’t save. Try again.', 'Try again', () => void change(method, url, body, { now, onError }));
      return null;
    }
  });
  queue = result;
  return result;
}

// ---------- what a reload would lose ----------

const unsaved = new Set<object>();
/** Marks something as not saved yet. Call the answer when it is. */
export function keepOpen(): () => void {
  const mark = {};
  unsaved.add(mark);
  return () => void unsaved.delete(mark);
}
export const useUnsaved = (active: boolean) => useEffect(() => (active ? keepOpen() : undefined), [active]);
export const nothingUnsaved = () => !unsaved.size && !pending.size && !holds && !state.toast;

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
    if (navigator.onLine) return void refresh();
    showSaved();
    set({ offline: true });
  };
  // Not every return of the connection is announced, for example when Tailscale comes back.
  const retry = setInterval(() => (state.offline || state.failed) && visible(), 10_000);
  // While Claude is busy, its answer can come any moment. While it waits for its limit, now and then is enough.
  const claude = (working: boolean) => !state.offline && state.projects?.some((p) => p.claude && (p.claude.state === 'working') === working) && visible();
  const soon = setInterval(() => claude(true), 4000);
  const slowly = setInterval(() => claude(false), 60_000);
  if (!navigator.onLine) showSaved();
  void refresh();
  document.addEventListener('visibilitychange', visible);
  addEventListener('pageshow', visible);
  addEventListener('focus', visible);
  addEventListener('online', online);
  addEventListener('offline', online);
  return () => {
    clearInterval(retry);
    clearInterval(soon);
    clearInterval(slowly);
    document.removeEventListener('visibilitychange', visible);
    removeEventListener('pageshow', visible);
    removeEventListener('focus', visible);
    removeEventListener('online', online);
    removeEventListener('offline', online);
  };
}
