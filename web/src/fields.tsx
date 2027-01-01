// Fields that save by themselves when left. What someone is typing is never replaced by news from the server, and
// stays on screen if saving fails.
import { type RefObject, type TextareaHTMLAttributes, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { euros, readEuros } from './format';
import { toast } from './store';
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
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      latest.current(true);
    };
  }, []);
  return { text: typed ?? saved, typed, setTyped, commit };
}

const SAME = Promise.resolve(true);

interface TextProps {
  value: string;
  label: string;
  className?: string;
  placeholder?: string;
  /** One line: Enter leaves the field, and it can't be emptied. */
  title?: boolean;
  onSave: (text: string) => Promise<unknown>;
}
export function TextField({ value, label, className = '', placeholder, title, onSave }: TextProps) {
  const { text, setTyped, commit } = useAutosave(value, (typed) => {
    const clean = (title ? typed.replace(/\s*\n\s*/g, ' ') : typed).trim();
    return clean === value || (title && !clean) ? SAME : onSave(clean);
  });
  return (
    <GrowingText
      className={`flat ${className}`}
      aria-label={label}
      placeholder={placeholder}
      value={text}
      onChange={(e) => setTyped(e.target.value)}
      onBlur={() => commit()}
      onKeyDown={(e) => {
        if (title && e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}

export function CostField({ value, label, note, onSave }: { value: number | null; label: string; note: string; onSave: (eur: number | null) => Promise<unknown> }) {
  const [focused, setFocused] = useState(false);
  const plain = value === null ? '' : String(value);
  const { text, typed, setTyped, commit } = useAutosave(plain, (input, leaving) => {
    const eur = readEuros(input);
    if (eur === undefined) {
      if (!leaving) toast('That didn’t save. Try again.');
      return undefined;
    }
    return eur === value ? SAME : onSave(eur);
  });
  return (
    <label>
      {label}
      <input
        inputMode="text"
        autoComplete="off"
        placeholder="Add"
        value={focused || typed !== null ? text : value === null ? '' : euros(value)}
        onFocus={(e) => {
          setFocused(true);
          const input = e.currentTarget;
          requestAnimationFrame(() => input === document.activeElement && input.select()); // select() would focus it again
        }}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <small>{note}</small>
    </label>
  );
}
