import { Person } from '@house/shared';
import { useEffect, useState } from 'react';
import { moveAndSay, projectNow } from './actions';
import { AddPage } from './AddPage';
import { Board } from './Board';
import { PEOPLE } from './format';
import { ProjectPage } from './ProjectPage';
import { close, open, useRoute } from './router';
import { blockedOffline, refresh, setMe, startStore, toast, useStore } from './store';
import { calm, Chip, Icon, IconButton, Sheet, Toast, useKeyboardSpace, usePageOpen, useSheetOpen, useWide } from './ui';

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

function Menu({ onClose }: { onClose: () => void }) {
  const me = useStore((s) => s.me);
  return (
    <Sheet title="Menu" onClose={onClose}>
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
  const project = route.page === 'project' ? projects?.find((p) => p.id === route.id) : undefined;
  const gone = route.page === 'project' && projects && !project;
  useEffect(() => {
    if (gone) close();
  }, [gone]);

  // Offline, nothing can be typed that couldn't be saved.
  useEffect(() => {
    if (!offline) return;
    const stop = (e: InputEvent) => {
      e.preventDefault();
      blockedOffline();
    };
    document.addEventListener('beforeinput', stop);
    return () => document.removeEventListener('beforeinput', stop);
  }, [offline]);

  return (
    <>
      <div id="app" inert={page || sheet}>
        <header className="hd">
          <h1>House Projects</h1>
          <IconButton icon="menu" label="Menu" className="nar" onClick={() => setMenu(true)} />
          <button type="button" className="lk wide" onClick={() => setMenu(true)}>
            {me ? `You are ${PEOPLE[me]}` : 'Who are you?'}
          </button>
          <IconButton icon="add" label="Add a project" className="nar add" onClick={() => open('/new')} />
          <button type="button" className="go wide" onClick={() => open('/new')}>
            <Icon name="add" />
            Add project
          </button>
        </header>
        <main>
          {offline && (
            <div id="off">
              <div className="say" style={{ paddingRight: 14 }}>
                <span>You’re offline. You can look, but not change anything.</span>
              </div>
            </div>
          )}
          {projects && <Board projects={projects} />}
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
      {project && <ProjectPage key={project.id} project={project} count={projects?.filter((p) => p.number !== null).length ?? 0} onClose={close} />}
      {route.page === 'new' && <AddPage onClose={close} onAdded={added} />}
      {!me && !later && projects && <FirstVisit onClose={() => setLater(true)} />}
      {menu && <Menu onClose={() => setMenu(false)} />}
      <Toast wide={wide} aboveFooter={route.page === 'new'} />
      <p id="grip-help" hidden>
        Drag it, or use the up and down arrow keys.
      </p>
      <div id="live" className="vh" aria-live="assertive" />
    </>
  );
}
