// The board, the done projects, a project and "add". Opening one adds to the history, so the iPhone's back swipe
// closes it instead of leaving the app.
import { useSyncExternalStore } from 'react';

export type Route = { page: 'board' } | { page: 'done' } | { page: 'new' } | { page: 'project'; id: number };

export function parse(path: string): Route {
  if (path === '/new') return { page: 'new' };
  if (path === '/done') return { page: 'done' };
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
  // Adding starts from any screen and ends on the board.
  if (to === '/new' && path() !== '/') history.replaceState(history.state, '', to);
  else history.pushState({ opened: true }, '', to);
  changed();
}

/** The screens beside the board. From one to another replaces it, so going back always gives the board. */
export function openView(to: '/done') {
  if (path() === to) return;
  if (path() === '/') history.pushState({ opened: true }, '', to);
  else history.replaceState(history.state, '', to);
  changed();
}

/** Back to where this was opened from. Goes back in the history when there is one, so it doesn't pile up. */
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
