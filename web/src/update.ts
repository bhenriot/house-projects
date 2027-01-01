// New versions. A home-screen app on the iPhone stays in memory, so it rarely reloads by itself: look for an update
// whenever it comes back to the front, and every 30 minutes. Then reload, but only when nothing can be lost.
import { registerSW } from 'virtual:pwa-register';
import { nothingUnsaved } from './store';

const QUIET_MS = 3000;
let lastTouch = 0;
for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove', 'scroll'])
  addEventListener(type, () => (lastTouch = performance.now()), { passive: true, capture: true });

/** Nobody is typing, choosing, dragging or reading a message with Undo, and everything has been saved. */
const canReload = () =>
  nothingUnsaved() &&
  !document.querySelector('.sheet') &&
  !document.activeElement?.matches('input:not([type=checkbox]),textarea') &&
  performance.now() - lastTouch > QUIET_MS;

let waiting: ReturnType<typeof setInterval> | undefined;
function whenSafe(go: () => void) {
  clearInterval(waiting);
  waiting = setInterval(() => {
    if (!canReload()) return;
    clearInterval(waiting);
    go();
  }, 1000);
}

export function startUpdates() {
  // Another worker took over, let in by this tab or another one. The plugin misses this on a page that was open since
  // the very first visit, when there was no worker yet: normal for a home-screen app.
  let had = !!navigator.serviceWorker?.controller;
  navigator.serviceWorker?.addEventListener('controllerchange', () => {
    if (had) whenSafe(() => location.reload());
    had = true;
  });
  const update = registerSW({
    immediate: true,
    onNeedRefresh: () => whenSafe(() => void update()),
    onNeedReload: () => {}, // done above
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => {
        if (navigator.onLine) void registration.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
      setInterval(check, 30 * 60_000);
    },
  });
}
