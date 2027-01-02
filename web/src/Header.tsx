import { useEffect, useRef } from 'react';
import { type Find, type Owner, OWNERS } from './find';
import { PEOPLE } from './format';
import { open, openView } from './router';
import { Icon, IconButton } from './ui';

interface Props {
  view: 'board' | 'done' | 'settings';
  find: Find;
  /** The search field is open, on a phone. */
  finding: boolean;
  onSearch: (q: string) => void;
  onOwners: (owners: Owner[]) => void;
  onFinding: (on: boolean) => void;
  /** To the board, without a search. */
  onHome: () => void;
  onMenu: () => void;
}

/** Whose projects show. On a phone between search and menu, on a computer beside the search field. */
const Owners = ({ owners, onOwners }: { owners: Find['owners']; onOwners: Props['onOwners'] }) => (
  <div className="owners" role="group" aria-label="Show projects of">
    {OWNERS.map((who) => (
      <label key={who}>
        <input type="checkbox" checked={owners.includes(who)} onChange={(e) => onOwners(OWNERS.filter((o) => (o === who ? e.target.checked : owners.includes(o))))} />
        {who === 'nobody' ? 'Nobody' : PEOPLE[who]}
      </label>
    ))}
  </div>
);

export function Header({ view, find, finding, onSearch, onOwners, onFinding, onHome, onMenu }: Props) {
  const field = useRef<HTMLInputElement>(null);
  const board = view === 'board';
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current && finding) field.current?.focus();
    opened.current = false;
  }, [finding]);
  return (
    <header className={`hd ${board ? (finding ? 'main find' : 'main') : 'sub'}`}>
      <IconButton icon="back" label="Back to the board" className="bk" onClick={onHome} />
      <h1>{board ? 'House Projects' : view === 'done' ? 'Done projects' : 'Settings'}</h1>
      <label className="field">
        <Icon name="find" />
        <input
          ref={field}
          type="search"
          placeholder="Search"
          aria-label="Search projects"
          autoComplete="off"
          enterKeyHint="search"
          data-offline
          value={find.q}
          onChange={(e) => onSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur(); // the keyboard makes room for the results
            if (e.key === 'Escape') onSearch('');
          }}
        />
      </label>
      {board && (
        <>
          <IconButton icon="add" label="Add a project" className="nar add" onClick={() => open('/new')} />
          <IconButton
            icon="find"
            label="Search"
            className="nar"
            onClick={() => {
              opened.current = true;
              onFinding(true);
            }}
          />
          <Owners owners={find.owners} onOwners={onOwners} />
          <IconButton icon="menu" label="Menu" className="nar" onClick={onMenu} />
        </>
      )}
      {!board && (
        <button type="button" className="lk wide" onClick={onHome}>
          Board
        </button>
      )}
      <button type="button" className={`lk wide ${view === 'done' ? 'on' : ''}`} aria-current={view === 'done' ? 'page' : undefined} onClick={() => openView('/done')}>
        Done
      </button>
      <button type="button" className={`lk wide ${view === 'settings' ? 'on' : ''}`} aria-current={view === 'settings' ? 'page' : undefined} onClick={() => openView('/settings')}>
        Settings
      </button>
      <button type="button" className="go wide" onClick={() => open('/new')}>
        <Icon name="add" />
        Add project
      </button>
    </header>
  );
}
