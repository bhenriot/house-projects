import { type Comment, Person, type Project } from '@house/shared';
import { useState } from 'react';
import { addComment, editComment, removeComment } from './actions';
import { GrowingText } from './fields';
import { ago, PEOPLE } from './format';
import { blockedOffline, setMe, useStore, useUnsaved } from './store';
import { Chip, IconButton, Sheet, SheetRow } from './ui';

function CommentSheet({ project, comment: c, onClose }: { project: number; comment: Comment; onClose: () => void }) {
  const [text, setText] = useState(c.text);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title="Your comment" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const clean = text.trim();
          if (busy || blockedOffline()) return;
          if (!clean || clean === c.text) return onClose();
          setBusy(true);
          const ok = await editComment(c, clean);
          setBusy(false);
          if (ok) onClose();
        }}
      >
        <GrowingText className="box" rows={2} aria-label="Your comment" maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="go" style={{ width: '100%', marginTop: 12 }} disabled={busy}>
          Save
        </button>
      </form>
      <SheetRow
        icon="bin"
        red
        onClick={() => {
          if (blockedOffline()) return;
          onClose();
          void removeComment(project, c);
        }}
      >
        Delete
      </SheetRow>
    </Sheet>
  );
}

// What's typed but not sent. Kept on the device: half a comment shouldn't be sent, and shouldn't be lost either.
const key = (project: number) => `house-projects:comment:${project}`;
const load = (project: number) => {
  try {
    return localStorage.getItem(key(project)) ?? '';
  } catch {
    return '';
  }
};
const keep = (project: number, text: string) => {
  try {
    if (text) localStorage.setItem(key(project), text);
    else localStorage.removeItem(key(project));
  } catch {
    // private browsing
  }
};

function NewComment({ project, me }: { project: number; me: Person }) {
  const [text, setText] = useState(() => load(project));
  const [busy, setBusy] = useState(false);
  useUnsaved(text !== '');
  const type = (value: string) => {
    setText(value);
    keep(project, value);
  };
  return (
    <form
      className="new"
      onSubmit={async (e) => {
        e.preventDefault();
        const clean = text.trim();
        if (!clean || busy || blockedOffline()) return;
        setBusy(true);
        const ok = await addComment(project, me, clean);
        setBusy(false);
        if (ok) type('');
      }}
    >
      <GrowingText
        className="box"
        placeholder="Add a comment"
        aria-label="Add a comment"
        maxLength={5000}
        readOnly={busy}
        value={text}
        onChange={(e) => type(e.target.value)}
      />
      <button type="submit" className="go" disabled={busy}>
        Send
      </button>
    </form>
  );
}

export function Comments({ project: p }: { project: Project }) {
  const me = useStore((s) => s.me);
  const [editing, setEditing] = useState<number | null>(null);
  const comment = p.comments.find((c) => c.id === editing);
  return (
    <div className="sec">
      <h3>Comments</h3>
      {p.comments.map((c) => (
        <div className="com" key={c.id}>
          <b>{PEOPLE[c.author]}</b>
          <small>
            {ago(c.at)}
            {c.edited && ', edited'}
          </small>
          <p>{c.text}</p>
          {c.author === me && <IconButton icon="dots" label="Edit or delete your comment" onClick={() => !blockedOffline() && setEditing(c.id)} />}
        </div>
      ))}
      {me ? (
        <NewComment project={p.id} me={me} />
      ) : (
        <>
          <p className="by">Who are you? Pick your name to add a comment.</p>
          <div className="chs" style={{ marginTop: 8 }}>
            {Person.options.map((who) => (
              <Chip key={who} on={false} onClick={() => setMe(who)}>
                {PEOPLE[who]}
              </Chip>
            ))}
          </div>
        </>
      )}
      {comment && <CommentSheet project={p.id} comment={comment} onClose={() => setEditing(null)} />}
    </div>
  );
}
