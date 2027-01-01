import { useEffect, useRef } from 'react';
import { open, openView } from './router';
import { Icon, IconButton } from './ui';

interface Props {
  view: 'board' | 'done' | 'settings';
  q: string;
  /** The search field (phone) and the filters are open. */
  finding: boolean;
  onSearch: (q: string) => void;
  onFinding: (on: boolean) => void;
  /** To the board, with everything shown. */
  onHome: () => void;
  onMenu: () => void;
}

export function Header({ view, q, finding, onSearch, onFinding, onHome, onMenu }: Props) {
  const field = useRef<HTMLInputElement>(null);
  const board = view === 'board';
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current && finding) field.current?.focus();
    opened.current = false;
  }, [finding]);
  return (
    <header className={`hd ${board ? (finding ? 'find' : '') : 'sub'}`}>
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
          value={q}
          onChange={(e) => onSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur(); // the keyboard makes room for the results
            if (e.key === 'Escape') onSearch('');
          }}
        />
      </label>
      {board && (
        <>
          <IconButton
            icon="find"
            label="Search, filter and sort"
            className="nar"
            onClick={() => {
              opened.current = true;
              onFinding(true);
            }}
          />
          <IconButton icon="menu" label="Menu" className="nar" onClick={onMenu} />
          <IconButton icon="add" label="Add a project" className="nar add" onClick={() => open('/new')} />
        </>
      )}
      {!board && (
        <button type="button" className="lk wide" onClick={onHome}>
          Board
        </button>
      )}
      <button
        type="button"
        className={`lk wide ${board && finding ? 'on' : ''}`}
        aria-expanded={board && finding}
        onClick={() => {
          if (board) return onFinding(!finding);
          onHome();
          onFinding(true);
        }}
      >
        Filter and sort
      </button>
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
