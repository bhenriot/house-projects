// Steps that can be put in order: by the grip, with the arrow keys on it, or with hidden buttons for VoiceOver.
// Used on the project page and when adding. Values from DESIGN-SPEC.md, "Dragging steps".
import { type ReactNode, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { blockedOffline, hold } from './store';
import { calm, Icon, say } from './ui';

const START = 3;
const EDGE = 70;
const SCROLL_PER_S = 900;

interface Props<T> {
  items: T[];
  /** What comes before the grip. */
  children: (item: T) => ReactNode;
  /** To place `number`, from 1. */
  onMove: (item: T, number: number) => void;
  /** Show only this many. `onUnfold` is asked to show the rest when a drag starts. */
  limit?: number;
  onUnfold?: () => void;
  /** Height of the bar over the top of the scrolling area. */
  covered?: number;
}

interface Live {
  pointer: number;
  row: HTMLElement;
  box: HTMLElement;
  y: number;
  startY: number;
  /** Where the finger was in the scrolled content. */
  start: number;
  dy: number;
  from: number;
  to: number;
  rows: HTMLElement[];
  /** Top and height of every row before anything moved. */
  sizes: { top: number; height: number }[];
  frame: number;
  time: number;
  scroll: number;
  release: () => void;
}

export function StepList<T extends { id: number | string; text: string; done?: boolean }>(props: Props<T>) {
  const { items, children, limit = items.length } = props;
  const list = useRef<HTMLDivElement>(null);
  const now = useRef(props);
  useEffect(() => {
    now.current = props;
  });

  /** Moves it, says so, and keeps the focus on the same step. */
  const move = (item: T, number: number) => {
    const count = now.current.items.length;
    if (number < 1 || number > count || blockedOffline()) return;
    flushSync(() => {
      if (number > (now.current.limit ?? count)) now.current.onUnfold?.();
      now.current.onMove(item, number);
    });
    say(`Step moved to ${number} of ${count}`);
    const grip = list.current?.querySelector<HTMLElement>(`[data-step="${item.id}"] .grip`);
    grip?.focus({ preventScroll: true });
    grip?.scrollIntoView({ block: 'nearest' });
  };

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    let live: Live | null = null;
    const place = (d: Live) => d.y - d.box.getBoundingClientRect().top + d.box.scrollTop;

    // Rows only slide with `transform` while dragging. Moving them in the page would break the pointer capture.
    const begin = (d: Live) => {
      if (now.current.limit !== undefined && now.current.limit < now.current.items.length) flushSync(() => now.current.onUnfold?.());
      d.rows = [...el.querySelectorAll<HTMLElement>('.step')];
      d.from = d.to = d.rows.indexOf(d.row);
      d.sizes = d.rows.map((r) => ({ top: r.offsetTop, height: r.offsetHeight }));
      el.classList.add('mv');
      d.time = performance.now();
      d.frame = requestAnimationFrame(tick);
    };

    const slide = (d: Live) => {
      const own = d.sizes[d.from]!;
      const last = d.sizes.at(-1)!;
      const [low, high] = [d.sizes[0]!.top - own.top, last.top + last.height - own.top - own.height];
      d.dy = Math.max(low, Math.min(high, place(d) - d.start));
      d.row.style.transform = `translateY(${d.dy}px)`;
      const top = own.top + d.dy;
      const bottom = top + own.height;
      d.to = d.from;
      d.rows.forEach((row, i) => {
        if (i === d.from) return;
        const { top: t, height } = d.sizes[i]!;
        const middle = t + height / 2;
        const by = i < d.from && top < middle ? 1 : i > d.from && bottom > middle ? -1 : 0;
        d.to -= by;
        row.style.transform = by ? `translateY(${by * own.height}px)` : '';
      });
      return { low, high };
    };

    const tick = (time: number) => {
      const d = live;
      if (!d) return;
      const seconds = Math.min(50, time - d.time) / 1000;
      d.time = time;
      const { low, high } = slide(d);
      const view = d.box.getBoundingClientRect();
      const around = el.getBoundingClientRect();
      const top = view.top + (now.current.covered ?? 0) + EDGE;
      const bottom = view.bottom - EDGE;
      let speed = 0;
      // Not past the ends of the list.
      if (d.y < top && (d.dy > low || around.top < top - EDGE + 8)) speed = -Math.min(1, (top - d.y) / EDGE);
      if (d.y > bottom && (d.dy < high || around.bottom > view.bottom - 8)) speed = Math.min(1, (d.y - bottom) / EDGE);
      // Safari drops fractions of a pixel, so add them up.
      d.scroll = speed ? d.scroll + speed * SCROLL_PER_S * seconds : 0;
      const whole = Math.trunc(d.scroll);
      if (whole) {
        d.box.scrollTop += whole;
        d.scroll -= whole;
      }
      d.frame = requestAnimationFrame(tick);
    };

    const end = (cancel: boolean) => {
      const d = live;
      if (!d) return;
      const started = d.frame !== 0;
      cancelAnimationFrame(d.frame);
      if (started && !cancel) slide(d);
      live = null;
      d.row.classList.remove('up');
      el.classList.remove('mv');
      if (!started) return d.release();
      const before = d.row.getBoundingClientRect().top;
      for (const row of d.rows) row.style.transform = '';
      const item = now.current.items[d.from];
      const changed = !cancel && d.to !== d.from && item;
      flushSync(() => {
        if (changed) now.current.onMove(item, d.to + 1);
        d.release();
      });
      if (changed) say(`Step moved to ${d.to + 1} of ${d.rows.length}`);
      d.row.querySelector<HTMLElement>('.grip')?.focus({ preventScroll: true });
      if (calm()) return;
      const gap = before - d.row.getBoundingClientRect().top;
      d.row.animate([{ transform: `translateY(${gap}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
    };

    const on = new AbortController();
    const { signal } = on;
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (live) return end(true); // a second finger
        const grip = e.target instanceof Element ? e.target.closest<HTMLElement>('.grip') : null;
        const row = grip?.closest<HTMLElement>('.step');
        const box = el.closest<HTMLElement>('.scro');
        if (!grip || !row || !box || !el.contains(grip) || e.button) return;
        e.preventDefault();
        grip.focus({ preventScroll: true });
        if (blockedOffline()) return;
        grip.setPointerCapture(e.pointerId);
        live = {
          pointer: e.pointerId, row, box, y: e.clientY, startY: e.clientY, start: 0, dy: 0, from: 0, to: 0, rows: [], sizes: [], frame: 0, time: 0, scroll: 0,
          release: hold(),
        };
        live.start = place(live);
        row.classList.add('up');
      },
      { signal },
    );
    document.addEventListener(
      'pointermove',
      (e) => {
        if (!live || e.pointerId !== live.pointer) return;
        live.y = e.clientY;
        if (!live.frame && Math.abs(live.y - live.startY) > START) begin(live);
      },
      { signal },
    );
    document.addEventListener('pointerup', (e) => live?.pointer === e.pointerId && end(false), { signal });
    document.addEventListener('pointercancel', (e) => live?.pointer === e.pointerId && end(true), { signal });
    addEventListener('blur', () => end(true), { signal });
    // First in line, so Escape doesn't also close the page.
    addEventListener(
      'keydown',
      (e) => {
        if (!live || e.key !== 'Escape') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        end(true);
      },
      { capture: true, signal },
    );
    return () => {
      on.abort();
      if (!live) return;
      cancelAnimationFrame(live.frame);
      live.release();
      live = null;
    };
  }, []);

  return (
    <div className="stl" ref={list}>
      {items.slice(0, limit).map((item, i) => (
        <div className={`step ${item.done ? 'ok' : ''}`} key={item.id} data-step={item.id}>
          {children(item)}
          {items.length > 1 && (
            <>
              <button
                type="button"
                className="ib grip"
                aria-label={`Move “${item.text}”, step ${i + 1} of ${items.length}`}
                aria-describedby="grip-help"
                onKeyDown={(e) => {
                  const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
                  if (!by) return;
                  e.preventDefault();
                  move(item, i + 1 + by);
                }}
              >
                <Icon name="grip" />
              </button>
              <span className="vh">
                {i > 0 && (
                  <button type="button" tabIndex={-1} onClick={() => move(item, i)}>
                    Move “{item.text}” up
                  </button>
                )}
                {i < items.length - 1 && (
                  <button type="button" tabIndex={-1} onClick={() => move(item, i + 2)}>
                    Move “{item.text}” down
                  </button>
                )}
              </span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
