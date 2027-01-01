// The board, the done projects, settings, a project and "add". Opening one adds to the history, so the iPhone's back swipe
// closes it instead of leaving the app.
import { useSyncExternalStore } from 'react';

export type Route = { page: 'board' } | { page: 'done' } | { page: 'settings'; /** The open one, from 1. */ question: number | null } | { page: 'new' } | { page: 'project'; id: number };

export function parse(path: string): Route {
  if (path === '/new') return { page: 'new' };
  if (path === '/done') return { page: 'done' };
  const settings = /^\/settings(?:\/(\d+))?$/.exec(path);
  if (settings) return { page: 'settings', question: settings[1] ? Number(settings[1]) : null };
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
export function openView(to: '/done' | '/settings') {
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

/** On a phone a question is a screen of its own, which the back swipe closes. On a computer (`wide`) it opens in its place in the list. */
export function openQuestion(number: number, wide: boolean) {
  const to = `/settings/${number}`;
  if (!wide && path() === '/settings') history.pushState({ opened: true }, '', to);
  else history.replaceState(history.state, '', to);
  changed();
}
export function closeQuestion(wide: boolean) {
  if (!path().startsWith('/settings/') || goingBack) return;
  if (!wide && (history.state as { opened?: boolean } | null)?.opened) {
    goingBack = true;
    history.back();
  } else {
    history.replaceState(history.state, '', '/settings');
    changed();
  }
}
