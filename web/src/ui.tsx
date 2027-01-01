// The small pieces every screen uses.
import type { ProjectStatus } from '@house/shared';
import { type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { STATUS } from './format';
import { clearToast, useStore } from './store';

// ---------- icons ----------

const PATHS = {
  find: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </>
  ),
  add: <path d="M12 4v16M4 12h16" />,
  back: <path d="m14.5 5-7 7 7 7" />,
  dots: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3.5" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  x: <path d="m6 6 12 12M18 6 6 18" />,
  photos: (
    <>
      <rect x="4" y="5" width="16" height="14" rx="1.5" />
      <path d="m4 16 5-5 4 4 2.5-2.500L20 17" />
    </>
  ),
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.300L12 6.300M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.700l1-1" />,
  ok: <path d="m5 12.5 5 5L19 7" />,
  top: <path d="M12 19V6M6 11.5 12 5.500l6 6M5 2.500h14" />,
  position: <path d="M8 20V5M4.5 8.5 8 5l3.5 3.500M16 4v15M12.5 15.5 16 19l3.5-3.5" />,
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />,
  bin: <path d="M5 7h14M9 7V4.500h6V7M7 7l1 13h8l1-13" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 3.500v3M12 17.500v3M3.5 12h3M17.5 12h3M6 6l2.1 2.100M15.9 15.9 18 18M18 6l-2.1 2.100M8.1 15.9 6 18" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  down: <path d="m5 9 7 7 7-7" />,
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ name, className = '', size }: { name: IconName; className?: string; size?: number }) => (
  <svg className={`ic ${className}`} viewBox="0 0 24 24" aria-hidden="true" style={size ? { width: size, height: size } : undefined}>
    {PATHS[name]}
  </svg>
);

const MARKS: Record<ProjectStatus, ReactNode> = {
  idea: null,
  planned: <path d="M8 1.500a6.5 6.5 0 0 1 0 13z" fill="currentColor" />,
  doing: <circle cx="8" cy="8" r="6.5" fill="currentColor" />,
  done: (
    <>
      <circle cx="8" cy="8" r="6.5" fill="currentColor" />
      <path d="m5 8.2 2.2 2.200L11 6.2" stroke="var(--card)" />
    </>
  ),
};
export const Status = ({ status }: { status: ProjectStatus }) => (
  <span className="st">
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" />
      {MARKS[status]}
    </svg>
    {STATUS[status]}
  </span>
);

const Window = ({ x, y }: { x: number; y: number }) => (
  <>
    <path d={`M${x} ${y}h20v32h-20z`} fill="#fff" />
    <path d={`M${x - 12} ${y}h10v32h-10zM${x + 22} ${y}h10v32h-10z`} fill="var(--roof)" />
    <path d={`M${x + 10} ${y}v32M${x} ${y + 16}h20`} stroke="var(--roof)" strokeWidth="2" />
  </>
);
/** Stands in for a picture. */
export const House = () => (
  <svg className="ph" viewBox="0 0 240 190" preserveAspectRatio="xMidYMax slice" role="img" aria-label="No picture yet">
    <path fill="var(--sky)" d="M0 0h240v190H0z" />
    <path d="M0 150q60-28 120-10t120-14v64H0z" fill="var(--hill)" />
    <path d="M62 74h122v116H62z" fill="var(--wall)" />
    <path d="m48 78 75-44 75 44zM160 34h14v34h-14z" fill="var(--roof)" />
    <Window x={86} y={90} />
    <Window x={140} y={90} />
    <path d="M112 190v-34a11 11 0 0 1 22 0v34z" fill="var(--roof)" />
    <path d="M0 184h240v6H0z" fill="var(--ground)" />
  </svg>
);

// ---------- controls ----------

export const IconButton = ({ icon, label, onClick, className = '' }: { icon: IconName; label: string; onClick?: () => void; className?: string }) => (
  <button type="button" className={`ib ${className}`} aria-label={label} onClick={onClick}>
    <Icon name={icon} />
  </button>
);

export const Chip = ({ on, onClick, children, className = '' }: { on: boolean; onClick: () => void; children: ReactNode; className?: string }) => (
  <button type="button" className={`ch ${className}`} aria-pressed={on} onClick={onClick}>
    {children}
  </button>
);

// ---------- the screen ----------

const query = (q: string) => {
  const media = matchMedia(q);
  return () =>
    useSyncExternalStore(
      (changed) => {
        media.addEventListener('change', changed);
        return () => media.removeEventListener('change', changed);
      },
      () => media.matches,
    );
};
export const useWide = query('(min-width: 1000px)');
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isTouch = () => matchMedia('(pointer: coarse)').matches;

/** Tells a screen reader, without showing anything. */
export function say(text: string) {
  const live = document.getElementById('live');
  if (!live) return;
  live.textContent = '';
  setTimeout(() => (live.textContent = text), 50);
}

/** Keeps footers and sheets above the phone's keyboard, through two CSS variables. */
export function useKeyboardSpace() {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const fit = () => {
      if (view.scale > 1.01) return; // pinched in
      document.documentElement.style.setProperty('--vt', `${view.offsetTop}px`);
      document.documentElement.style.setProperty('--vh', `${view.height}px`);
    };
    fit();
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    // Once the keyboard is up and the page has shrunk, the field may have ended up below it.
    const reveal = (e: FocusEvent) => {
      const field = e.target;
      if (isTouch() && field instanceof HTMLElement && field.matches('input,textarea'))
        setTimeout(() => field === document.activeElement && field.scrollIntoView({ block: 'nearest' }), 350);
    };
    document.addEventListener('focusin', reveal);
    return () => {
      document.removeEventListener('focusin', reveal);
      view.removeEventListener('resize', fit);
      view.removeEventListener('scroll', fit);
    };
  }, []);
}

// ---------- pages and sheets: dialogs over the board ----------

// How many of each are open. What's behind is made inert by App and Page.
const layers = { page: 0, sheet: 0 };
const layerListeners = new Set<() => void>();
function useLayer(kind: keyof typeof layers) {
  useLayoutEffect(() => {
    const count = (by: number) => {
      layers[kind] += by;
      document.body.classList.toggle('lock', layers.page + layers.sheet > 0);
      for (const listener of layerListeners) listener();
    };
    count(1);
    return () => count(-1);
  }, [kind]);
}
const useLayers = (kind: keyof typeof layers) =>
  useSyncExternalStore(
    (changed) => {
      layerListeners.add(changed);
      return () => void layerListeners.delete(changed);
    },
    () => layers[kind] > 0,
  );
export const usePageOpen = () => useLayers('page');
export const useSheetOpen = () => useLayers('sheet');

/** Escape closes, Tab stays inside, and focus goes back to where it was. */
function useDialog(ref: RefObject<HTMLDivElement | null>, onClose: () => void, active: boolean) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const card = before?.closest('[data-id]')?.getAttribute('data-id');
    return () => {
      // Once what's behind isn't inert any more.
      requestAnimationFrame(() => {
        if (document.activeElement && document.activeElement !== document.body) return;
        const back = before?.isConnected ? before : card ? document.querySelector<HTMLElement>(`[data-id="${card}"] button`) : null;
        back?.focus({ preventScroll: true });
      });
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
      }
      if (e.key !== 'Tab' || !ref.current) return;
      const all = [...ref.current.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"]),input,textarea,[tabindex="0"]')].filter((x) => x.offsetParent);
      const [first, last] = [all[0], all.at(-1)];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || !ref.current.contains(at))) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [active, ref]);
}

export function Page({ className, label, onClose, children }: { className: string; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const behind = useSheetOpen();
  useLayer('page');
  useDialog(ref, onClose, !behind);
  return (
    <>
      <div className="veil" onClick={onClose} />
      <div ref={ref} className={`page ${className}`} role="dialog" aria-modal="true" aria-label={label} inert={behind}>
        {children}
      </div>
    </>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useLayer('sheet');
  useDialog(ref, onClose, true);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return createPortal(
    <>
      <div className="veil" id="veil2" onClick={onClose} />
      <div ref={ref} className="sheet" role="dialog" aria-modal="true" aria-labelledby={id}>
        <header>
          <h2 id={id} ref={heading} tabIndex={-1}>
            {title}
          </h2>
          <IconButton icon="x" label="Close" onClick={onClose} />
        </header>
        {children}
      </div>
    </>,
    document.body,
  );
}

export const SheetRow = ({ icon, children, note, red, onClick }: { icon?: IconName; children: ReactNode; note?: string; red?: boolean; onClick: () => void }) => (
  <button type="button" className={`opt ${red ? 'red' : ''}`} onClick={onClick}>
    {icon && <Icon name={icon} />}
    <span>{children}</span>
    {note && <small>{note}</small>}
  </button>
);

export function Toast({ wide, aboveFooter }: { wide: boolean; aboveFooter: boolean }) {
  const toast = useStore((s) => s.toast);
  const page = usePageOpen();
  const sheet = useSheetOpen();
  return createPortal(
    <div id="toast" role="status" aria-live="polite" className={`${wide || page || sheet ? 'low' : ''} ${aboveFooter ? 'up' : ''}`}>
      {toast && (
        <div className="say" key={toast.id}>
          <span>{toast.text}</span>
          {toast.button && (
            <button
              type="button"
              onClick={() => {
                clearToast(toast.id);
                toast.onClick?.();
              }}
            >
              {toast.button}
            </button>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}

/** Runs once the web font is in, because text then takes other space. */
export function useFontsReady(): boolean {
  const [ready, setReady] = useState(document.fonts?.status === 'loaded');
  useEffect(() => void document.fonts?.ready.then(() => setReady(true)), []);
  return ready;
}
