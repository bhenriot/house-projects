// The main picture area: a row of full-width slides with the browser's own scrolling.
import type { Picture } from '@house/shared';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { pictureUrl } from './pictures';
import { calm, House, Icon, say, useSheetOpen } from './ui';

export interface Shown {
  id: number | null;
  index: number;
  /** Goes to a picture, also one that is still on its way. */
  show: (id: number, slide?: boolean) => void;
  setRow: (row: HTMLDivElement | null) => void;
  onScroll: () => void;
  step: (by: number) => void;
}

const jump = (row: HTMLDivElement | null, i: number, smooth = false) =>
  row?.scrollTo({ left: i * row.clientWidth, behavior: smooth && !calm() ? 'smooth' : 'instant' });

/** Keeps track of the picture being shown, also when pictures are added, moved or removed. */
export function useShown(pictures: Picture[]): Shown {
  const [state, setState] = useState({ id: pictures[0]?.id ?? null, index: 0 });
  const found = pictures.findIndex((p) => p.id === state.id);
  // The one shown is gone: show what took its place.
  const index = found >= 0 ? found : Math.max(0, Math.min(state.index, pictures.length - 1));
  const id = pictures[index]?.id ?? null;
  if (id !== state.id && found < 0) setState({ id, index });

  const [row, setRow] = useState<HTMLDivElement | null>(null);

  const [want, setWant] = useState<{ id: number; slide: boolean } | null>(null);
  const handled = useRef(want);
  const ids = pictures.map((p) => p.id).join();
  useLayoutEffect(() => {
    const to = pictures.findIndex((p) => p.id === want?.id);
    if (want === handled.current) jump(row, index);
    else if (to >= 0) {
      handled.current = want;
      jump(row, to, want?.slide);
    }
    // Only when the pictures change or one is asked for, never because of a swipe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, want, row]);
  useEffect(() => {
    const again = () => jump(row, index);
    addEventListener('resize', again);
    return () => removeEventListener('resize', again);
  }, [row, index]);

  return {
    id,
    index,
    setRow,
    show: (to, slide = false) => setWant({ id: to, slide }),
    step: (by) => {
      const to = index + by;
      if (to >= 0 && to < pictures.length) jump(row, to, true);
    },
    onScroll: () => {
      if (!row) return;
      const i = Math.round(row.scrollLeft / row.clientWidth);
      if (i === index || !pictures[i]) return;
      setState({ id: pictures[i].id, index: i });
      say(`Picture ${i + 1} of ${pictures.length}`);
    },
  };
}

interface Props {
  pictures: Picture[];
  shown: Shown;
  onAdd: () => void;
  onMakeMain: () => void;
  onRemove: () => void;
}
export function Carousel({ pictures, shown, onAdd, onMakeMain, onRemove }: Props) {
  const n = pictures.length;
  const sheet = useSheetOpen();
  const { index, step, setRow, onScroll } = shown;
  useEffect(() => {
    if (n < 2 || sheet) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.target instanceof Element && e.target.matches('input:not([type=checkbox]),textarea')) return;
      e.preventDefault();
      step(e.key === 'ArrowLeft' ? -1 : 1);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });

  if (!n)
    return (
      <button type="button" className="im" aria-label="Add a picture" onClick={onAdd}>
        <House />
      </button>
    );
  return (
    <>
      <div
        className="car"
        ref={setRow}
        onScroll={onScroll}
        {...(n > 1 && { tabIndex: 0, role: 'region', 'aria-roledescription': 'carousel', 'aria-label': 'Pictures' })}
      >
        {pictures.map((p, i) => (
          <div className="sl" key={p.id}>
            <img
              src={pictureUrl(p.key, 'full')}
              alt={n > 1 ? `Picture ${i + 1} of ${n}` : 'Picture'}
              draggable={false}
              onError={(e) => {
                // Offline, and never opened on this device: the smaller one from the card is always kept.
                const card = pictureUrl(p.key, 'card');
                if (!e.currentTarget.src.endsWith(card)) e.currentTarget.src = card;
              }}
            />
          </div>
        ))}
      </div>
      {n > 1 && (
        <>
          <button type="button" className="arr l" aria-label="Previous picture" hidden={index === 0} onClick={() => step(-1)}>
            <Icon name="back" />
          </button>
          <button type="button" className="arr r" aria-label="Next picture" hidden={index === n - 1} onClick={() => step(1)}>
            <Icon name="back" />
          </button>
        </>
      )}
      <div className="ctl">
        {n > 1 && (
          <span aria-label={`Picture ${index + 1} of ${n}`}>
            {index + 1} / {n}
          </span>
        )}
        {index > 0 && (
          <button type="button" onClick={onMakeMain}>
            Make main
          </button>
        )}
        <button type="button" aria-label="Remove this picture" onClick={onRemove}>
          <Icon name="bin" />
        </button>
      </div>
    </>
  );
}

export function Thumbnails({ pictures, shown, onAdd }: { pictures: Picture[]; shown: Shown; onAdd: () => void }) {
  return (
    <div className="ths">
      {pictures.length > 1 &&
        pictures.map((p, i) => (
          <button type="button" key={p.id} aria-label={`Show picture ${i + 1}`} aria-current={i === shown.index} onClick={() => shown.show(p.id, true)}>
            <img src={pictureUrl(p.key, 'card')} alt="" draggable={false} />
          </button>
        ))}
      <button type="button" aria-label="Add a picture" onClick={onAdd}>
        <Icon name="add" />
      </button>
    </div>
  );
}
