// One project. The page itself is the editor: every field saves by itself.
import { isRough, type Project, ProjectStatus, type StagedPicture } from '@house/shared';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { attachPicture, deleteProject, markRead, moveAndSay, movePicture, patchProject, removePicture, restorePicture, setStatus, unread } from './actions';
import { NoBudget } from './Board';
import { Carousel, Thumbnails, useShown } from './Carousel';
import { Comments } from './Comments';
import { CostField, TextField } from './fields';
import { an, budget, contractor, folk, STATUS, when } from './format';
import { DateBox, HelperChips, OwnerChips, SeasonChips } from './pickers';
import { AddPictureSheet, sendPicture } from './pictures';
import { blockedOffline, toast, useStore } from './store';
import { ClaudeNote, CostBasis } from './Claude';
import { Steps } from './Steps';
import { Chip, Icon, IconButton, Page, Sheet, SheetRow, Status, useWide } from './ui';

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
      <span className="lb">Who’s helping</span>
      <HelperChips value={p.helpers} contractor={contractor(p)} onPick={(who, on) => void patchProject(p.id, { helpers: { [who]: on } })} />
      <span className="lb">Name for the contractor, in this project only</span>
      <TextField
        boxed
        oneLine
        label="Name for the contractor, in this project only"
        value={contractor(p)}
        onSave={(contractorLabel) => patchProject(p.id, { contractorLabel })}
      />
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

  // Opening it, or seeing a comment arrive while it's open, clears the dot for this person.
  const { me, offline, house } = useStore((s) => s);
  const rough = isRough(house);
  const isNew = unread(p, me);
  useEffect(() => {
    if (me && isNew && !offline) markRead(p, me);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, isNew, offline, p.comments.length]);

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
  const working = p.claude?.state === 'working';
  const figure = (by: Project['diyBy'], eur: number | null) => {
    if (by === 'person') return 'Your figure';
    return by !== 'claude' ? '' : eur === null ? 'Claude: not realistic' : 'Claude’s figure';
  };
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
              <TextField oneLine required className="ti" label="Title" value={p.title} onSave={(title) => patchProject(p.id, { title })} />
              <p className="lead">
                <button type="button" className="pill" aria-label={`Status: ${STATUS[p.status]}. Change`} onClick={ask('status')}>
                  <Status status={p.status} />
                </button>
                {money ? <b>{money}</b> : <NoBudget project={p} />}
              </p>
              <button type="button" className="row" onClick={ask('people')}>
                <span>{folk(p)}</span>
              </button>
              <TextField
                label="Description"
                placeholder={working && p.descriptionBy === 'empty' ? 'Claude is writing this…' : 'Add a description'}
                value={p.description ?? ''}
                onSave={(description) => patchProject(p.id, { description })}
              />
              {p.descriptionBy === 'claude' && <p className="by">Claude’s suggestion. Tap to change it.</p>}
              <ClaudeNote project={p} />
              {wide && whenSection}
            </div>
          </div>
          <div className="body rgt">
            <Steps project={p} />
            <div className="sec">
              <h3>
                Cost <small>{claude ? (rough ? 'Rough estimate' : 'Estimate') : ''}</small>
              </h3>
              <div className="two">
                <CostField
                  label="Doing it ourselves"
                  value={p.diyEur}
                  empty={working && p.diyBy === 'empty' ? 'Estimating' : 'Add'}
                  note={figure(p.diyBy, p.diyEur)}
                  onSave={(diyEur) => patchProject(p.id, { diyEur })}
                />
                <CostField
                  label={`With ${an(contractor(p))}`}
                  value={p.contractorEur}
                  empty={working && p.contractorBy === 'empty' ? 'Estimating' : 'Add'}
                  note={figure(p.contractorBy, p.contractorEur)}
                  onSave={(contractorEur) => patchProject(p.id, { contractorEur })}
                />
              </div>
              <CostBasis project={p} />
            </div>
            <Comments project={p} />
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
