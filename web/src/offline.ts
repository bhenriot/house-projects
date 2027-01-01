// What the app can still show without the server: the board as last seen, and every picture on a card.
import { Board } from '@house/shared';
import { pictureUrl } from './pictures';

const BOARD = 'house-projects:board';

export function saveBoard(board: Board) {
  try {
    localStorage.setItem(BOARD, JSON.stringify(board));
  } catch {
    // private browsing, or full: then there is no offline copy
  }
}

/** Null when there is none, or when it was saved by a version that looked different. */
export function savedBoard(): Board | null {
  try {
    return Board.safeParse(JSON.parse(localStorage.getItem(BOARD) ?? 'null')).data ?? null;
  } catch {
    return null;
  }
}

let last = '';
/** Fetches card pictures that aren't kept yet and drops those no project has any more. */
export async function keepCards(board: Board) {
  const urls = board.projects.flatMap((p) => p.pictures.map((x) => pictureUrl(x.key, 'card')));
  if (!('caches' in window) || urls.join() === last) return;
  last = urls.join();
  const cache = await caches.open('cards');
  const wanted = new Set(urls);
  const kept = new Set<string>();
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (wanted.has(path)) kept.add(path);
    else await cache.delete(request);
  }
  for (const url of wanted) {
    if (kept.has(url)) continue;
    await cache.add(url).catch(() => (last = '')); // tried again with the next answer
  }
}
