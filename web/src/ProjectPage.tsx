// One project. The page itself is the editor: every field saves by itself.
import { Person, type Project, ProjectStatus, Season, type StagedPicture } from '@house/shared';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { attachPicture, deleteProject, moveAndSay, movePicture, patchProject, removePicture, restorePicture, setStatus } from './actions';
import { Carousel, Thumbnails, useShown } from './Carousel';
import { CostField, TextField } from './fields';
import { an, budget, contractor, folk, PEOPLE, STATUS, when } from './format';
import { AddPictureSheet, sendPicture } from './pictures';
import { blockedOffline, toast } from './store';
import { Chip, Icon, IconButton, Page, Sheet, SheetRow, Status, useWide } from './ui';

const SEASONS: Record<Season, string> = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };
export const SeasonChips = ({ value, onPick }: { value: Season | null; onPick: (s: Season | null) => void }) => (
  <div className="chs">
    {Season.options.map((s) => (
      <Chip key={s} on={value === s} onClick={() => onPick(value === s ? null : s)}>
        {SEASONS[s]}
      </Chip>
    ))}
  </div>
);
export const OwnerChips = ({ value, onPick }: { value: Person | null; onPick: (p: Person | null) => void }) => (
  <div className="chs">
    {[...Person.options, null].map((who) => (
      <Chip key={who} on={value === who} onClick={() => onPick(who)}>
        {who ? PEOPLE[who] : 'Nobody yet'}
      </Chip>
    ))}
  </div>
);

function StatusSheet({ project, onClose, onPick }: { project: Project; onClose: () => void; onPick: (s: ProjectStatus) => void }) {
  return (
    <Sheet title="Status" onClose={onClose}>
      {ProjectStatus.options.map((s) => (
        <button type="button" key={s} className="opt" aria-pressed={project.status === s} onClick={() => onPick(s)}>
          <Status status={s} />
          {project.status === s && <Icon name="ok" className="tk" />}
        </button>
      ))}
    </Sheet>
  );
}

function PeopleSheet({ project: p, onClose }: { project: Project; onClose: () => void }) {
  return (
    <Sheet title="People" onClose={onClose}>
      <span className="lb" style={{ marginTop: 0 }}>
        Owner
      </span>
      <OwnerChips value={p.owner} onPick={(owner) => void patchProject(p.id, { owner })} />
    </Sheet>
  );
}

function WhenSheet({ project: p, onClose }: { project: Project; onClose: () => void }) {
  return (
    <Sheet title="When" onClose={onClose}>
      <label className="lb" htmlFor="when" style={{ marginTop: 0 }}>
        Target date
      </label>
      <DateBox id="when" value={p.targetDate} onPick={(targetDate) => void patchProject(p.id, { targetDate })} />
      <span className="lb">Best season</span>
      <SeasonChips value={p.bestSeason} onPick={(bestSeason) => void patchProject(p.id, { bestSeason })} />
    </Sheet>
  );
}

/** Typing a year gives half dates like 0002-01-01 on the way. Those aren't passed on. */
export function DateBox({ id, value, onPick }: { id: string; value: string | null; onPick: (date: string | null) => void }) {
  const [typed, setTyped] = useState(value ?? '');
  return (
    <input
      className="box"
      id={id}
      type="date"
      style={{ maxWidth: 220 }}
      value={typed}
      onChange={(e) => {
        const date = e.target.value;
        setTyped(date);
        if ((!date && !e.target.validity.badInput) || date >= '2000') onPick(date || null);
      }}
    />
  );
}

type SheetName = 'status' | 'people' | 'when' | 'more' | 'position' | 'picture';

export function ProjectPage({ project: p, count, onClose }: { project: Project; /** of numbered projects */ count: number; onClose: () => void }) {
  const wide = useWide();
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const closeSheet = () => setSheet(null);
  /** Opens a sheet where things can be changed. */
  const ask = (name: SheetName) => () => !blockedOffline() && setSheet(name);
  const shown = useShown(p.pictures);

  const hero = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLDivElement>(null);
  const [solid, setSolid] = useState(false);
  useEffect(() => close.current?.querySelector('button')?.focus({ preventScroll: true }), []);

  const added = async (picture: StagedPicture) => {
    const answer = await attachPicture(p.id, picture.key);
    const mine = answer?.board.projects.find((x) => x.id === p.id)?.pictures.find((x) => x.key === picture.key);
    if (mine) shown.show(mine.id, true);
    return mine;
  };
  const sendFiles = async (files: File[]) => {
    setSheet(null);
    toast('Getting the picture…', undefined, undefined, 0);
    let last;
    let failed = false;
    for (const file of files) {
      const picture = await sendPicture(file);
      const mine = picture && (await added(picture));
      if (mine) last = mine;
      else failed = true;
    }
    if (last && !failed) toast('Picture added');
  };
  const makeMain = async () => {
    const { id, index } = shown;
    if (id === null || !(await movePicture(p.id, id, 1))) return;
    toast('Now the main picture', 'Undo', () => void movePicture(p.id, id, index + 1));
  };
  const remove = async () => {
    const picture = p.pictures[shown.index];
    if (!picture || !(await removePicture(p.id, picture))) return;
    toast('Picture removed', 'Undo', () => void restorePicture(picture.id).then(() => shown.show(picture.id)));
  };

  const move = (number: number) => {
    closeSheet();
    void moveAndSay(p, number);
  };

  const money = budget(p);
  const claude = p.diyBy === 'claude' || p.contractorBy === 'claude';
  const figure = (by: Project['diyBy'], eur: number | null) => (eur === null ? '' : by === 'person' ? 'Your figure' : 'Claude’s figure');
  const whenSection: ReactNode = (
    <div className="sec">
      <button type="button" className="row" onClick={ask('when')}>
        <span>When</span>
        <small>{when(p)}</small>
      </button>
    </div>
  );

  return (
    <>
      <Page className="proj" label={p.title} onClose={onClose}>
        <div ref={close} className={`nav ${solid ? 'solid' : ''}`}>
          <IconButton icon={wide ? 'x' : 'back'} label={wide ? 'Close' : 'Back to the board'} onClick={onClose} />
          <b aria-hidden="true">{p.title}</b>
          <IconButton icon="dots" label={p.number === null ? 'Delete' : 'Move or delete'} onClick={ask('more')} />
        </div>
        <div className="scro" tabIndex={-1} onScroll={(e) => setSolid(e.currentTarget.scrollTop > (hero.current?.offsetHeight ?? 0) - 64)}>
          <div className="lft">
            <div className="hero" ref={hero}>
              <Carousel pictures={p.pictures} shown={shown} onAdd={ask('picture')} onMakeMain={() => void makeMain()} onRemove={() => void remove()} />
              <span className="plate">{p.number ?? <Icon name="ok" size={38} />}</span>
            </div>
            <Thumbnails pictures={p.pictures} shown={shown} onAdd={ask('picture')} />
            <div className="body" style={{ paddingBottom: wide ? 26 : 0 }}>
              <TextField title className="ti" label="Title" value={p.title} onSave={(title) => patchProject(p.id, { title })} />
              <p className="lead">
                <button type="button" className="pill" aria-label={`Status: ${STATUS[p.status]}. Change`} onClick={ask('status')}>
                  <Status status={p.status} />
                </button>
                {money ? <b>{money}</b> : <span className="wt">No budget</span>}
              </p>
              <button type="button" className="row" onClick={ask('people')}>
                <span>{folk(p)}</span>
              </button>
              <TextField
                label="Description"
                placeholder="Add a description"
                value={p.description ?? ''}
                onSave={(description) => patchProject(p.id, { description })}
              />
              {p.descriptionBy === 'claude' && <p className="by">Claude’s suggestion. Tap to change it.</p>}
              {wide && whenSection}
            </div>
          </div>
          <div className="body rgt">
            <div className="sec">
              <h3>
                Cost <small>{claude ? 'Rough estimate' : ''}</small>
              </h3>
              <div className="two">
                <CostField
                  label="Doing it ourselves"
                  value={p.diyEur}
                  note={figure(p.diyBy, p.diyEur)}
                  onSave={(diyEur) => patchProject(p.id, { diyEur })}
                />
                <CostField
                  label={`With ${an(contractor(p))}`}
                  value={p.contractorEur}
                  note={figure(p.contractorBy, p.contractorEur)}
                  onSave={(contractorEur) => patchProject(p.id, { contractorEur })}
                />
              </div>
            </div>
            {!wide && whenSection}
          </div>
        </div>
      </Page>
      {sheet === 'status' && (
        <StatusSheet
          project={p}
          onClose={closeSheet}
          onPick={(status) => {
            closeSheet();
            if (status === 'done' && p.status !== 'done') onClose();
            void setStatus(p, status);
          }}
        />
      )}
      {sheet === 'people' && <PeopleSheet project={p} onClose={closeSheet} />}
      {sheet === 'when' && <WhenSheet project={p} onClose={closeSheet} />}
      {sheet === 'picture' && (
        <AddPictureSheet
          onClose={closeSheet}
          onFiles={(files) => void sendFiles(files)}
          onPicture={(picture) => {
            closeSheet();
            void added(picture).then((ok) => ok && toast('Picture added'));
          }}
        />
      )}
      {sheet === 'position' && (
        <Sheet title="Move to position" onClose={closeSheet}>
          <div className="chs">
            {Array.from({ length: count }, (_, i) => (
              <Chip key={i} on={p.number === i + 1} onClick={() => move(i + 1)}>
                {i + 1}
              </Chip>
            ))}
          </div>
        </Sheet>
      )}
      {sheet === 'more' && (
        <Sheet title={p.title} onClose={closeSheet}>
          {p.number !== null && p.number > 1 && (
            <SheetRow icon="top" onClick={() => move(1)}>
              Move to top
            </SheetRow>
          )}
          {p.number !== null && count > 1 && (
            <SheetRow icon="position" note={`Now ${p.number}`} onClick={() => setSheet('position')}>
              Move to position…
            </SheetRow>
          )}
          <SheetRow
            icon="bin"
            red
            note="You can undo this"
            onClick={() => {
              closeSheet();
              onClose();
              void deleteProject(p);
            }}
          >
            Delete
          </SheetRow>
        </Sheet>
      )}
    </>
  );
}
