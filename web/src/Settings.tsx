// Who you are, what the house is like, and what Claude learned about it.
import { type Answer, dealtWith, hasAnswer, inShort, type LearnedFact, Person, type Question, QUESTIONS } from '@house/shared';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { editFact, removeFact, saveAnswer } from './actions';
import { GrowingText } from './fields';
import { inWords, PEOPLE } from './format';
import { closeQuestion, openQuestion } from './router';
import { blockedOffline, getState, setMe, toast, useStore, useUnsaved } from './store';
import { Chip, IconButton, Page, Sheet, SheetRow, useWide } from './ui';

function FactSheet({ fact, onClose }: { fact: LearnedFact; onClose: () => void }) {
  return (
    <Sheet title={fact.label} onClose={onClose}>
      <ValueForm label={fact.label} value={fact.value} unit={fact.unit} onClose={onClose} onSave={(value) => editFact(fact, value)} />
      <SheetRow
        icon="bin"
        red
        onClick={() => {
          if (blockedOffline()) return;
          onClose();
          void removeFact(fact);
        }}
      >
        Remove
      </SheetRow>
    </Sheet>
  );
}

/** One value to change, with its unit beside it. `note` goes above the button. */
export function ValueForm({ label, value, unit, note, onClose, onSave }: { label: string; value: string; unit: string | null; note?: ReactNode; onClose: () => void; onSave: (value: string) => Promise<unknown> }) {
  const [text, setText] = useState(value);
  const [busy, setBusy] = useState(false);
  const number = /^[\d.,\s]+$/.test(value);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const clean = text.trim().replace(/\s+/g, ' ');
        if (busy || blockedOffline()) return;
        if (!clean || clean === value) return onClose();
        setBusy(true);
        const ok = await onSave(clean);
        setBusy(false);
        if (ok) onClose();
      }}
    >
      {number ? (
        <div className="num">
          <input className="box" inputMode="decimal" autoComplete="off" aria-label={label} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
          {unit}
        </div>
      ) : (
        <>
          <GrowingText className="box" aria-label={label} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
          {unit}
        </>
      )}
      {note}
      <button type="submit" className="go" style={{ width: '100%', marginTop: 12 }} disabled={busy}>
        Save
      </button>
    </form>
  );
}

/** The next one that isn't answered or skipped, after this one and then from the start. */
function nextAfter(index: number): number | undefined {
  const { answers } = getState().house;
  return QUESTIONS.map((_, i) => (index + 1 + i) % QUESTIONS.length).find((i) => !dealtWith(answers[QUESTIONS[i]!.key]));
}

/** Saved with Next, and when it's closed with something changed. Only Skip leaves it as it was. */
function useQuestion(index: number, wide: boolean) {
  const q = QUESTIONS[index]!;
  const saved = useStore((s) => s.house.answers[q.key]);
  const [picks, setPicks] = useState<string[][]>(() => q.parts.map((_, i) => saved?.picks[i] ?? []));
  const [words, setWords] = useState(saved?.words ?? '');
  const [busy, setBusy] = useState(false);
  const now = JSON.stringify([picks, words.trim()]);
  const [first] = useState(now);
  const changed = now !== first;
  useUnsaved(changed);

  const closing = useRef<(() => void) | null>(null);
  useEffect(() => {
    closing.current = changed && !busy ? () => void saveAnswer(q.key, { picks, words: words.trim(), skipped: false }) : null;
  });
  const left = useRef(false);
  useEffect(() => {
    const leave = () => !left.current && closing.current?.();
    const hidden = () => document.visibilityState === 'hidden' && leave();
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      leave();
    };
  }, []);

  const go = async (answer: Answer) => {
    if (busy || blockedOffline()) return;
    setBusy(true);
    const ok = await saveAnswer(q.key, answer);
    setBusy(false);
    if (!ok) return;
    left.current = true;
    const next = nextAfter(index);
    if (next !== undefined) return openQuestion(next + 1, wide);
    closeQuestion(wide);
    toast(`All ${QUESTIONS.length} done. Thank you.`);
  };
  return {
    q,
    picks,
    words,
    setWords,
    pick: (part: number, to: string[]) => setPicks((all) => all.map((p, i) => (i === part ? to : q.key === 'garden' && to.length ? [] : p))),
    next: () => void go({ picks, words: words.trim(), skipped: !hasAnswer({ picks, words }) }),
    skip: () => void go({ picks: [], words: '', skipped: true }),
    busy,
  };
}
type Form = ReturnType<typeof useQuestion>;

const Box = ({ id, unit, value, onChange }: { id: string; unit: string; value: string; onChange: (v: string) => void }) => (
  <div className="num">
    <input className="box" aria-labelledby={id} inputMode="decimal" autoComplete="off" maxLength={9} value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))} />
    {unit}
  </div>
);

function QuestionForm({ form: { q, picks, words, setWords, pick } }: { form: Form }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <div className="qs">
      <h2 className="big" tabIndex={-1} ref={heading}>
        {q.ask}
      </h2>
      {q.parts.map((part, i) => {
        const now = picks[i] ?? [];
        const id = `part-${q.key}-${i}`;
        return (
          <div key={id} {...('options' in part && { role: 'group', ...(part.label ? { 'aria-labelledby': id } : { 'aria-label': q.ask }) })}>
            {part.label ? (
              <span className="lb" id={id}>
                {part.label}
              </span>
            ) : (
              <div style={{ height: 14 }} />
            )}
            {'unit' in part ? (
              <Box id={id} unit={part.unit} value={now[0] ?? ''} onChange={(v) => pick(i, v ? [v] : [])} />
            ) : (
              <div className="chs">
                {part.options.map((o) => (
                  <Chip key={o} on={now.includes(o)} onClick={() => pick(i, now.includes(o) ? now.filter((x) => x !== o) : part.many ? [...now, o] : [o])}>
                    {o}
                  </Chip>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <label className="lb" htmlFor="own-words">
        In your own words
      </label>
      <GrowingText id="own-words" className="box" rows={2} maxLength={1000} placeholder={`For example: ${q.example}`} value={words} onChange={(e) => setWords(e.target.value)} />
      <p className="by">Use this alone, or with an answer above. Claude gets your answers for its estimates, so leave out your street address.</p>
    </div>
  );
}
const Foot = ({ form }: { form: Form }) => (
  <div className="ft pair">
    <button type="button" className="ch" onClick={form.skip}>
      Skip
    </button>
    <button type="button" className="go" onClick={form.next}>
      Next
    </button>
  </div>
);

/** On a phone: a screen of its own, over Settings. `number` is from 1. */
export function QuestionPage({ number }: { number: number }) {
  return QUESTIONS[number - 1] ? <QuestionScreen key={number} index={number - 1} /> : null;
}
function QuestionScreen({ index }: { index: number }) {
  const form = useQuestion(index, false);
  const answers = useStore((s) => s.house.answers);
  const close = () => closeQuestion(false);
  return (
    <Page className="ques" label={`Question ${index + 1}`} onClose={close}>
      <div className="ph2">
        <IconButton icon="x" label="Close" onClick={close} />
        <h2>
          Question {index + 1} of {QUESTIONS.length}
        </h2>
      </div>
      <div className="segs" aria-hidden="true">
        {QUESTIONS.map((q) => (
          <i key={q.key} className={dealtWith(answers[q.key]) ? 'y' : ''} />
        ))}
      </div>
      <div className="scro">
        <div className="body">
          <QuestionForm form={form} />
        </div>
      </div>
      <Foot form={form} />
    </Page>
  );
}
function QuestionInPlace({ index }: { index: number }) {
  const form = useQuestion(index, true);
  return (
    <div className="openq">
      <QuestionForm form={form} />
      <Foot form={form} />
    </div>
  );
}

function Row({ q, answer, onClick }: { q: Question; answer: Answer | undefined; onClick: () => void }) {
  const short = answer ? inShort(q, answer) : '';
  const rest = answer?.words ? '' : answer?.skipped ? 'Skipped' : 'Add';
  return (
    <button type="button" className="q" onClick={onClick}>
      <span>{q.name}</span>
      <b className={short ? '' : rest === 'Add' ? 'no' : 'sk'}>{short || rest}</b>
      {answer?.words && <i>{answer.words}</i>}
    </button>
  );
}

/** `question` is the open one, from 1. */
export function Settings({ question }: { question: number | null }) {
  const { me, house } = useStore((s) => s);
  const wide = useWide();
  const [fact, setFact] = useState<LearnedFact | null>(null);
  const all = QUESTIONS.length;
  const left = QUESTIONS.filter((q) => !dealtWith(house.answers[q.key])).length;
  const open = (i: number) => !blockedOffline() && openQuestion(i + 1, wide);
  const index = question !== null && QUESTIONS[question - 1] ? question - 1 : null;
  return (
    <>
      <div className="set">
        <div>
          <div className="bx">
            <h2>Who are you?</h2>
            <p>For comments and the red dot, on this device only.</p>
            <div className="who2">
              {Person.options.map((who) => (
                <Chip key={who} on={me === who} onClick={() => setMe(who)}>
                  {PEOPLE[who]}
                </Chip>
              ))}
            </div>
          </div>
          <div className="bx">
            <h2>Learned from your corrections</h2>
            <p>{house.facts.length ? 'Claude uses these in every new estimate.' : 'When you correct a guess about the house, it’s kept here.'}</p>
            {house.facts.map((f) => (
              <div className="fact" key={f.id}>
                <span>{f.label}</span>
                <b>{inWords(f)}</b>
                <IconButton icon="dots" label={`Change or remove ${f.label}`} onClick={() => !blockedOffline() && setFact(f)} />
              </div>
            ))}
          </div>
        </div>
        <div className="bx">
          <h2>About the house</h2>
          <p>
            {left ? `${all - left} of ${all} done. Estimates say “rough” until you’ve answered or skipped the rest.` : `All ${all} done. Estimates no longer say “rough”.`}
          </p>
          {left > 0 && (index === null || !wide) && (
            <button type="button" className="go" style={{ width: '100%', marginBottom: 12 }} onClick={() => open(QUESTIONS.findIndex((q) => !dealtWith(house.answers[q.key])))}>
              {left === all ? 'Answer the questions' : left === 1 ? 'Answer the last one' : `Answer the other ${left}`}
            </button>
          )}
          {QUESTIONS.map((q, i) =>
            wide && index === i ? <QuestionInPlace key={q.key} index={i} /> : <Row key={q.key} q={q} answer={house.answers[q.key]} onClick={() => open(i)} />,
          )}
        </div>
      </div>
      {fact && <FactSheet fact={fact} onClose={() => setFact(null)} />}
    </>
  );
}
