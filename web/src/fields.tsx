// Fields that save by themselves when left. What someone is typing is never replaced by news from the server, and
// stays on screen if saving fails.
import { type RefObject, type TextareaHTMLAttributes, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { euros, readEuros } from './format';
import { toast, useStore, useUnsaved } from './store';
import { useFontsReady } from './ui';

/** A text box as tall as its text. */
export function GrowingText({ ref, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: RefObject<HTMLTextAreaElement | null> }) {
  const own = useRef<HTMLTextAreaElement>(null);
  const box = ref ?? own;
  const fonts = useFontsReady();
  useLayoutEffect(() => {
    const fit = () => {
      const t = box.current;
      if (!t) return;
      t.style.height = 'auto';
      t.style.height = `${t.scrollHeight + t.offsetHeight - t.clientHeight}px`;
    };
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [box, props.value, props.placeholder, fonts]);
  return <textarea ref={box} rows={1} {...props} />;
}

/**
 * News from the server waits until the field is left, also when nothing has been typed yet: otherwise Claude's text
 * could appear under the cursor, in the middle of the first word.
 */
function useStill(value: string) {
  const [still, setStill] = useState<string | null>(null);
  /** Saved while still in the field, for instance because the app went to the background. */
  const saved = (text: string) => (ok: unknown) => {
    if (ok !== null) setStill((s) => (s === null ? null : text));
    return ok;
  };
  return { value: still ?? value, focus: () => setStill(value), blur: () => setStill(null), saved };
}

/** `save` answers null when it failed. `typed` is null while nobody has changed anything. */
function useAutosave(saved: string, save: (typed: string, leaving: boolean) => Promise<unknown> | undefined) {
  const [typed, setTyped] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // A later "Try again" worked.
  if (failed && typed === saved) {
    setTyped(null);
    setFailed(false);
  }

  const sending = useRef<string | null>(null);
  const commit = (leaving = false) => {
    if (typed === null || typed === sending.current) return;
    const text = typed;
    const result = save(text, leaving);
    if (!result) return;
    sending.current = text;
    void result.then((ok) => {
      sending.current = null;
      if (ok === null) setFailed(true);
      else setTyped((now) => (now === text ? null : now));
    });
  };

  // Closing the page, swiping back or leaving the app doesn't blur the field first.
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(() => {
    const hidden = () => document.visibilityState === 'hidden' && latest.current(true);
    const gone = () => latest.current(true);
    document.addEventListener('visibilitychange', hidden);
    addEventListener('pagehide', gone);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      removeEventListener('pagehide', gone);
      latest.current(true);
    };
  }, []);
  useUnsaved(typed !== null);
  // Typed just before the connection went: save it now that it's back.
  const offline = useStore((s) => s.offline);
  useEffect(() => {
    if (!offline && failed) latest.current(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offline]);
  return { text: typed ?? saved, typed, setTyped, commit };
}

const SAME = Promise.resolve(true);

interface TextProps {
  value: string;
  label: string;
  className?: string;
  placeholder?: string;
  /** In a bordered box instead of plain on the page. */
  boxed?: boolean;
  /** Enter leaves the field. */
  oneLine?: boolean;
  /** Emptying it brings back what was there. */
  required?: boolean;
  onSave: (text: string) => Promise<unknown>;
}
export function TextField({ value: latest, label, className = '', placeholder, boxed, oneLine, required, onSave }: TextProps) {
  const { value, focus, blur, saved } = useStill(latest);
  const { text, setTyped, commit } = useAutosave(value, (typed) => {
    const clean = (oneLine ? typed.replace(/\s*\n\s*/g, ' ') : typed).trim();
    return clean === value || (required && !clean) ? SAME : onSave(clean).then(saved(clean));
  });
  return (
    <GrowingText
      className={`${boxed ? 'box' : 'flat'} ${className}`}
      aria-label={label}
      placeholder={placeholder}
      value={text}
      onChange={(e) => setTyped(e.target.value)}
      onFocus={focus}
      onBlur={() => {
        commit();
        blur();
      }}
      onKeyDown={(e) => {
        if (oneLine && e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}

/** `empty`: what it says when there is no cost. */
export function CostField({ value, label, note, empty, onSave }: { value: number | null; label: string; note: string; empty: string; onSave: (eur: number | null) => Promise<unknown> }) {
  const [focused, setFocused] = useState(false);
  const { value: plain, focus, blur, saved } = useStill(value === null ? '' : String(value));
  const { text, typed, setTyped, commit } = useAutosave(plain, (input, leaving) => {
    const eur = readEuros(input);
    if (eur === undefined) {
      if (!leaving) toast('That didn’t save. Try again.');
      return undefined;
    }
    return eur === readEuros(plain) ? SAME : onSave(eur).then(saved(eur === null ? '' : String(eur)));
  });
  return (
    <label>
      {label}
      <input
        inputMode="text"
        autoComplete="off"
        placeholder={empty}
        value={focused || typed !== null ? text : value === null ? '' : euros(value)}
        onFocus={(e) => {
          setFocused(true);
          focus();
          const input = e.currentTarget;
          requestAnimationFrame(() => input === document.activeElement && input.select()); // select() would focus it again
        }}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={() => {
          setFocused(false);
          commit();
          blur();
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <small>{note}</small>
    </label>
  );
}
