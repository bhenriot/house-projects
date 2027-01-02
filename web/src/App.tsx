import { Person } from '@house/shared';
import { useEffect, useRef, useState } from 'react';
import { moveAndSay, projectNow } from './actions';
import { AddPage } from './AddPage';
import { Board, DoneBoard } from './Board';
import { ALL } from './find';
import { PEOPLE } from './format';
import { Header } from './Header';
import { QuestionPage, Settings } from './Settings';
import { ProjectPage } from './ProjectPage';
import { close, openView, useRoute } from './router';
import { blockedOffline, refresh, setMe, startStore, toast, useStore } from './store';
import { calm, Chip, say, Sheet, SheetRow, Toast, useKeyboardSpace, usePageOpen, useSheetOpen, useWide } from './ui';

function FirstVisit({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Who are you?" onClose={onClose}>
      <p className="by" style={{ margin: '0 0 12px', fontSize: 17 }}>
        You choose once on each phone or computer. It’s for comments and the red dot.
      </p>
      <div className="who2">
        {Person.options.map((who) => (
          <Chip key={who} on={false} onClick={() => setMe(who)}>
            {PEOPLE[who]}
          </Chip>
        ))}
      </div>
    </Sheet>
  );
}

function Menu({ done, onClose }: { /** how many */ done: number; onClose: () => void }) {
  const me = useStore((s) => s.me);
  return (
    <Sheet title="Menu" onClose={onClose}>
      <SheetRow
        icon="ok"
        note={String(done)}
        onClick={() => {
          onClose();
          openView('/done');
        }}
      >
        Done projects
      </SheetRow>
      <SheetRow
        icon="gear"
        onClick={() => {
          onClose();
          openView('/settings');
        }}
      >
        Settings
      </SheetRow>
      <div className="opt" style={{ cursor: 'default' }}>
        <span>You are</span>
        <span className="chs" style={{ marginLeft: 'auto' }}>
          {Person.options.map((who) => (
            <Chip key={who} on={me === who} onClick={() => setMe(who)}>
              {PEOPLE[who]}
            </Chip>
          ))}
        </span>
      </div>
    </Sheet>
  );
}

/** Shows where the new project ended up. */
function added(id: number) {
  close();
  const project = projectNow(id);
  const number = project?.number;
  if (!number) toast('Added to Done');
  else if (number === 1) toast('Added as number 1');
  else toast(`Added as number ${number}`, 'Move to top', () => void moveAndSay(project, 1));
  setTimeout(() => document.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }), 50);
}

export function App() {
  const { projects, failed, offline, me } = useStore((s) => s);
  const wide = useWide();
  const page = usePageOpen();
  const sheet = useSheetOpen();
  const [menu, setMenu] = useState(false);
  const [later, setLater] = useState(false);
  useKeyboardSpace();
  useEffect(startStore, []);

  const route = useRoute();
  // What's on screen, or behind a project.
  const [view, setView] = useState<'board' | 'done' | 'settings'>('board');
  if ((route.page === 'board' || route.page === 'done' || route.page === 'settings') && route.page !== view) setView(route.page);
  useEffect(() => scrollTo(0, 0), [view]);
  const [find, setFind] = useState(ALL);
  const [finding, setFinding] = useState(false);
  const home = () => {
    setFind((f) => ({ ...f, q: '' }));
    setFinding(false);
    if (view !== 'board') close();
  };
  const board = projects?.filter((p) => p.number !== null);
  const done = projects?.filter((p) => p.number === null);
  // Claude takes a while: tell a screen reader when it's done.
  const busy = useRef(new Set<number>());
  useEffect(() => {
    const now = new Set(projects?.flatMap((p) => (p.claude?.state === 'working' ? p.id : [])));
    for (const p of projects ?? []) if (busy.current.has(p.id) && !p.claude) say(`Estimate ready for ${p.title}`);
    busy.current = now;
  }, [projects]);
  const project = route.page === 'project' ? projects?.find((p) => p.id === route.id) : undefined;
  const gone = route.page === 'project' && projects && !project;
  useEffect(() => {
    if (gone) close();
  }, [gone]);

  // Offline, nothing can be typed that couldn't be saved.
  useEffect(() => {
    if (!offline) return;
    const stop = (e: InputEvent) => {
      if (e.target instanceof HTMLElement && e.target.dataset.offline !== undefined) return; // searching works offline
      e.preventDefault();
      blockedOffline();
    };
    document.addEventListener('beforeinput', stop);
    return () => document.removeEventListener('beforeinput', stop);
  }, [offline]);

  return (
    <>
      <div id="app" inert={page || sheet}>
        <Header
          view={view}
          find={find}
          finding={finding}
          onSearch={(q) => {
            setFind((f) => ({ ...f, q }));
            if (view !== 'board') close();
          }}
          onOwners={(owners) => setFind((f) => ({ ...f, owners }))}
          onFinding={setFinding}
          onHome={home}
          onMenu={() => setMenu(true)}
        />
        <main>
          {offline && (
            <div id="off">
              <div className="say" style={{ paddingRight: 14 }}>
                <span>You’re offline. You can look, but not change anything.</span>
              </div>
            </div>
          )}
          {board && view === 'board' && <Board projects={board} find={find} onClear={() => setFind(ALL)} />}
          {done && view === 'done' && <DoneBoard projects={done} />}
          {projects && view === 'settings' && <Settings question={route.page === 'settings' ? route.question : null} />}
          {!projects && failed && (
            <div className="none">
              <h2>The projects didn’t load</h2>
              <p>Check the connection to the house, then try again.</p>
              <button type="button" className="go" onClick={() => void refresh()}>
                Try again
              </button>
            </div>
          )}
        </main>
      </div>
      {project && <ProjectPage key={project.id} project={project} count={board?.length ?? 0} onClose={close} />}
      {route.page === 'settings' && route.question !== null && !wide && projects && <QuestionPage number={route.question} />}
      {route.page === 'new' && (
        <AddPage
          onClose={close}
          onAdded={(id) => {
            home();
            setFind(ALL); // nothing may hide the new one
            added(id);
          }}
        />
      )}
      {!me && !later && projects && <FirstVisit onClose={() => setLater(true)} />}
      {menu && <Menu done={done?.length ?? 0} onClose={() => setMenu(false)} />}
      <Toast wide={wide} aboveFooter={route.page === 'new' || (route.page === 'settings' && route.question !== null && !wide)} />
      <p id="grip-help" hidden>
        Drag it, or use the up and down arrow keys.
      </p>
      <div id="live" className="vh" aria-live="assertive" />
    </>
  );
}
