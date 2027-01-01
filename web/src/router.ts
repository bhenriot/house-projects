// Three addresses: the board, a project and "add". Opening one adds to the history, so the iPhone's back swipe
// closes it instead of leaving the app.
import { useSyncExternalStore } from 'react';

export type Route = { page: 'board' } | { page: 'new' } | { page: 'project'; id: number };

export function parse(path: string): Route {
  if (path === '/new') return { page: 'new' };
  const id = /^\/project\/(\d+)$/.exec(path)?.[1];
  return id ? { page: 'project', id: Number(id) } : { page: 'board' };
}

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
/** Going back takes a moment. Asking twice would leave the app. */
let goingBack = false;
addEventListener('popstate', () => {
  goingBack = false;
  changed();
});
history.scrollRestoration = 'manual';

const path = () => location.pathname;
export const useRoute = (): Route =>
  parse(
    useSyncExternalStore((l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    }, path),
  );

export function open(to: '/new' | `/project/${number}`) {
  history.pushState({ opened: true }, '', to);
  changed();
}

/** Back to the board. Goes back in the history when that's where we came from, so it doesn't pile up. */
export function close() {
  if (path() === '/' || goingBack) return;
  if ((history.state as { opened?: boolean } | null)?.opened) {
    goingBack = true;
    history.back();
  } else {
    history.replaceState(null, '', '/');
    changed();
  }
}
