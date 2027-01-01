// Dragging cards: hold for a moment on a phone, or just move the mouse. Timings approved by Boris, see DESIGN-SPEC.md.
import { type RefObject, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { getState, hold } from './store';
import { calm, isTouch, say } from './ui';

const HOLD_MS = 350;
const TOUCH_SLOP = 8;
const MOUSE_SLOP = 6;
const EDGE = 90;
const SCROLL_PER_S = 960; // 16px per frame at 60 frames a second

export interface CardDrag {
  id: number;
  /** All numbered projects, as they'd be if the card were dropped now. */
  order: number[];
}

interface Live {
  id: number;
  from: number;
  order: number[];
  ghost: HTMLElement;
  x: number;
  y: number;
  /** From the card's corner to the finger. */
  dx: number;
  dy: number;
  frame: number;
  time: number;
  scroll: number;
  release: () => void;
  dropping?: boolean;
}

/**
 * `ids` are the numbered projects in order; only those can be dragged. `onDrop` gets the new number, from 1.
 * `refuse` is there when dragging is off: it says why.
 */
export function useCardDrag(grid: RefObject<HTMLOListElement | null>, ids: number[], onDrop: (id: number, number: number) => void, refuse: (() => void) | null): CardDrag | null {
  const [drag, setDrag] = useState<CardDrag | null>(null);
  const now = useRef({ ids, onDrop, refuse });
  useEffect(() => {
    now.current = { ids, onDrop, refuse };
  });

  useEffect(() => {
    const list = grid.current;
    if (!list) return;
    let live: Live | null = null;
    let waiting: { x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
    let mouse: { card: HTMLElement; x: number; y: number } | null = null;
    let ignoreClicksUntil = -Infinity;

    const cardOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('.card:not(.done)') : null);
    const cards = () => [...list.querySelectorAll<HTMLElement>('.card:not(.done)')];
    const idOf = (card: HTMLElement) => Number(card.dataset.id);
    const cardFor = (id: number) => cards().find((c) => idOf(c) === id);

    const begin = (card: HTMLElement, x: number, y: number) => {
      if (live || getState().offline || now.current.ids.length < 2 || !card.isConnected) return false;
      if (now.current.refuse) {
        ignoreClicksUntil = performance.now() + 400;
        now.current.refuse();
        return false;
      }
      const id = idOf(card);
      const order = now.current.ids;
      const box = card.getBoundingClientRect();
      const ghost = card.cloneNode(true) as HTMLElement;
      ghost.classList.add('ghost');
      ghost.removeAttribute('data-id');
      ghost.inert = true;
      Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
      document.body.append(ghost);
      navigator.vibrate?.(12);
      live = {
        id, order, ghost, x, y, from: order.indexOf(id), dx: x - box.left, dy: y - box.top, time: performance.now(), scroll: 0,
        release: hold(), frame: requestAnimationFrame(tick),
      };
      flushSync(() => setDrag({ id, order }));
      return true;
    };

    /** Takes the place of the card under the finger; the others slide aside. */
    const over = (d: Live) => {
      const box = list.getBoundingClientRect();
      const [px, py] = [d.x - box.left, d.y - box.top];
      const all = cards();
      const under = all.find((c) => px >= c.offsetLeft && px <= c.offsetLeft + c.offsetWidth && py >= c.offsetTop && py <= c.offsetTop + c.offsetHeight);
      if (!under || idOf(under) === d.id) return;
      const before = new Map(all.map((c) => [c, [c.offsetLeft, c.offsetTop] as const]));
      const to = d.order.indexOf(idOf(under));
      const order = d.order.filter((x) => x !== d.id);
      order.splice(to, 0, d.id);
      place(d, order);
      if (calm()) return;
      for (const [card, [left, top]] of before) {
        if (idOf(card) === d.id) continue;
        const [x, y] = [left - card.offsetLeft, top - card.offsetTop];
        if (x || y) card.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
      }
    };
    const place = (d: Live, order: number[]) => {
      d.order = order;
      flushSync(() => setDrag({ id: d.id, order }));
      const plate = d.ghost.querySelector('.plate');
      if (plate) plate.textContent = String(order.indexOf(d.id) + 1);
    };

    const tick = (time: number) => {
      if (!live || live.dropping) return;
      const seconds = Math.min(50, time - live.time) / 1000;
      live.time = time;
      const top = (document.querySelector('.hd')?.getBoundingClientRect().bottom ?? 0) + EDGE;
      const bottom = innerHeight - EDGE;
      let speed = 0;
      if (live.y < top) speed = -Math.min(1, (top - live.y) / EDGE);
      if (live.y > bottom) speed = Math.min(1, (live.y - bottom) / EDGE);
      live.scroll = speed ? live.scroll + speed * SCROLL_PER_S * seconds : 0;
      const whole = Math.trunc(live.scroll);
      if (whole) {
        scrollBy({ top: whole, behavior: 'instant' });
        live.scroll -= whole;
      }
      live.ghost.style.left = `${live.x - live.dx}px`;
      live.ghost.style.top = `${live.y - live.dy}px`;
      over(live);
      live.frame = requestAnimationFrame(tick);
    };

    const finish = (d: Live, cancelled: boolean) => {
      if (live !== d) return;
      live = null;
      d.ghost.remove();
      const to = d.order.indexOf(d.id);
      const title = getState().projects?.find((p) => p.id === d.id)?.title ?? '';
      // The change is on screen before the drag's own order goes, so nothing jumps.
      flushSync(() => {
        if (!cancelled && to !== d.from) now.current.onDrop(d.id, to + 1);
        d.release();
        setDrag(null);
      });
      if (!cancelled && to !== d.from) say(`${title} is now number ${to + 1}`);
    };

    const drop = (cancel = false) => {
      const d = live;
      if (!d || d.dropping) return;
      d.dropping = true;
      cancelAnimationFrame(d.frame);
      ignoreClicksUntil = performance.now() + 400;
      if (cancel) {
        const order = d.order.filter((x) => x !== d.id);
        order.splice(d.from, 0, d.id);
        place(d, order);
      }
      const end = cardFor(d.id)?.getBoundingClientRect();
      if (calm() || !end) return finish(d, cancel);
      d.ghost.style.scale = '1';
      const slide = d.ghost.animate(
        [{ left: d.ghost.style.left, top: d.ghost.style.top }, { left: `${end.left}px`, top: `${end.top}px` }],
        { duration: 160, easing: 'ease-out', fill: 'forwards' },
      );
      slide.onfinish = slide.oncancel = () => finish(d, cancel);
    };

    const stopWaiting = () => {
      if (waiting) clearTimeout(waiting.timer);
      waiting = null;
    };

    const on = new AbortController();
    const { signal } = on;
    list.addEventListener(
      'touchstart',
      (e) => {
        stopWaiting();
        if (e.touches.length > 1) return drop(true);
        const card = cardOf(e.target);
        const touch = e.touches[0];
        if (!card || !touch) return;
        const { clientX: x, clientY: y } = touch;
        waiting = {
          x,
          y,
          timer: setTimeout(() => {
            waiting = null;
            begin(card, x, y);
          }, HOLD_MS),
        };
      },
      { passive: true, signal },
    );
    // Not passive: once the card is lifted, the page must not scroll.
    list.addEventListener(
      'touchmove',
      (e) => {
        const touch = e.touches[0];
        if (!touch) return;
        if (live) {
          e.preventDefault();
          live.x = touch.clientX;
          live.y = touch.clientY;
        } else if (waiting && Math.hypot(touch.clientX - waiting.x, touch.clientY - waiting.y) > TOUCH_SLOP) stopWaiting();
      },
      { passive: false, signal },
    );
    list.addEventListener(
      'touchend',
      (e) => {
        stopWaiting();
        if (!live) return;
        e.preventDefault();
        drop();
      },
      { signal },
    );
    list.addEventListener('touchcancel', () => (stopWaiting(), drop(true)), { signal });
    list.addEventListener('contextmenu', (e) => isTouch() && cardOf(e.target) && e.preventDefault(), { signal });

    list.addEventListener(
      'mousedown',
      (e) => {
        const card = cardOf(e.target);
        // Phones send a pretend mouse press after a touch.
        if (e.button === 0 && card && performance.now() > ignoreClicksUntil + 200) mouse = { card, x: e.clientX, y: e.clientY };
      },
      { signal },
    );
    addEventListener(
      'mousemove',
      (e) => {
        if (!mouse) return;
        if (live) {
          live.x = e.clientX;
          live.y = e.clientY;
        } else if (Math.hypot(e.clientX - mouse.x, e.clientY - mouse.y) > MOUSE_SLOP && !begin(mouse.card, mouse.x, mouse.y)) mouse = null;
      },
      { signal },
    );
    addEventListener(
      'mouseup',
      () => {
        if (mouse) drop();
        mouse = null;
      },
      { signal },
    );
    addEventListener('keydown', (e) => e.key === 'Escape' && live && (e.preventDefault(), drop(true)), { signal });
    addEventListener('blur', () => drop(true), { signal });
    list.addEventListener(
      'click',
      (e) => {
        if (performance.now() > ignoreClicksUntil) return;
        e.preventDefault();
        e.stopPropagation();
      },
      { capture: true, signal },
    );

    return () => {
      on.abort();
      stopWaiting();
      if (!live) return;
      cancelAnimationFrame(live.frame);
      live.ghost.remove();
      live.release();
      live = null;
      setDrag(null);
    };
  }, [grid]);

  return drag;
}
