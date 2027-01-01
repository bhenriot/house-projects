// The steps on the project page.
import { Helper, type Project, type Step } from '@house/shared';
import { useEffect, useRef, useState } from 'react';
import { addStep, moveStep, patchStep, removeStep } from './actions';
import { TextField } from './fields';
import { day, nameOf } from './format';
import { DateBox } from './pickers';
import { StepList } from './StepList';
import { blockedOffline, useUnsaved } from './store';
import { Chip, Icon, Sheet } from './ui';

/** Longer lists show this many, until asked or until a step is dragged. */
const SHORT = 4;

function StepSheet({ project: p, step, onClose }: { project: Project; step: Step; onClose: () => void }) {
  return (
    <Sheet title="Step" onClose={onClose}>
      <TextField boxed oneLine required label="Step" value={step.text} onSave={(text) => patchStep(p.id, step.id, { text })} />
      <span className="lb">Who</span>
      <div className="chs">
        {Helper.options.map((who) => (
          <Chip key={who} on={step.person === who} onClick={() => void patchStep(p.id, step.id, { person: step.person === who ? null : who })}>
            {nameOf(who, p)}
          </Chip>
        ))}
      </div>
      <label className="lb" htmlFor="step-date">
        By
      </label>
      <DateBox id="step-date" value={step.dueDate} onPick={(dueDate) => void patchStep(p.id, step.id, { dueDate })} />
      <div className="chs" style={{ marginTop: 18 }}>
        <button
          type="button"
          className="ch"
          style={{ color: 'var(--red)' }}
          onClick={() => {
            onClose();
            void removeStep(p.id, step.id);
          }}
        >
          Delete step
        </button>
      </div>
    </Sheet>
  );
}

function NewStep({ onAdd }: { onAdd: (text: string) => Promise<unknown> }) {
  const [text, setText] = useState('');
  const add = () => {
    const step = text.trim();
    if (!step || blockedOffline()) return;
    setText('');
    void onAdd(step).then((ok) => ok === null && setText((now) => now || step));
  };
  useUnsaved(text !== '');
  // Typed but not added when the page closes: meant as a step all the same.
  const leave = useRef(add);
  useEffect(() => {
    leave.current = add;
  });
  useEffect(() => () => leave.current(), []);
  return (
    <form
      className="new"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <input
        className="box"
        placeholder="Add a step"
        aria-label="Add a step"
        autoComplete="off"
        enterKeyHint="done"
        maxLength={500}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="ib add" aria-label="Add this step">
        <Icon name="add" />
      </button>
    </form>
  );
}

export function Steps({ project: p }: { project: Project }) {
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const n = p.steps.length;
  const limit = all || n <= SHORT + 1 ? n : SHORT;
  const step = p.steps.find((s) => s.id === editing);
  return (
    <div className="sec">
      <h3>
        Steps <small>{n > 0 && `${p.steps.filter((s) => s.done).length} of ${n} done`}</small>
      </h3>
      <StepList items={p.steps} limit={limit} onUnfold={() => setAll(true)} covered={56} onMove={(s, number) => void moveStep(p.id, s.id, number)}>
        {(s) => (
          <>
            <label>
              <input
                type="checkbox"
                aria-label={s.text}
                checked={s.done}
                onChange={(e) => void patchStep(p.id, s.id, { done: e.target.checked })}
              />
            </label>
            <button type="button" className="txt" onClick={() => !blockedOffline() && setEditing(s.id)}>
              <span>{s.text}</span>
              {(s.person || s.dueDate) && (
                <small>{[s.person && nameOf(s.person, p), s.dueDate && `by ${day(s.dueDate)}`].filter(Boolean).join(', ')}</small>
              )}
            </button>
          </>
        )}
      </StepList>
      {limit < n && (
        <button type="button" className="in" onClick={() => setAll(true)}>
          Show {n - limit} more steps
        </button>
      )}
      {p.stepsBy === 'empty' && !n && p.claude?.state === 'working' && <p className="by">Claude is writing these…</p>}
      {p.stepsBy === 'claude' && n > 0 && <p className="by">Claude’s suggestion. Tap a step to change it.</p>}
      <NewStep
        onAdd={(text) => {
          setAll(true);
          return addStep(p.id, text);
        }}
      />
      {step && <StepSheet project={p} step={step} onClose={() => setEditing(null)} />}
    </div>
  );
}
