import { type Board, type NewProject, ProjectStatus } from '@house/shared';
import { useEffect, useRef, useState } from 'react';
import { addFiles, addStaged, clearDraft, getDraft, picturesSent, setDraft, useDraft } from './draft';
import { GrowingText } from './fields';
import { readEuros, STATUS } from './format';
import { LinkSheet, Pickers } from './pictures';
import { DateBox, OwnerChips, SeasonChips } from './ProjectPage';
import { blockedOffline, change, toast } from './store';
import { Chip, Icon, IconButton, Page } from './ui';

export function AddPage({ onClose, onAdded }: { onClose: () => void; onAdded: (id: number) => void }) {
  const d = useDraft();
  const title = useRef<HTMLTextAreaElement>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [link, setLink] = useState(false);
  useEffect(() => title.current?.focus(), []);

  const save = async () => {
    if (saving || blockedOffline()) return;
    if (!getDraft().title.trim()) {
      setError('Give it a title first.');
      title.current?.focus();
      return;
    }
    setSaving(true);
    await picturesSent();
    const now = getDraft();
    const [diyEur, contractorEur] = [readEuros(now.diy), readEuros(now.contractor)];
    if (diyEur === undefined || contractorEur === undefined) {
      setSaving(false);
      toast('That didn’t save. Try again.');
      document.getElementById(diyEur === undefined ? 'draft-diy' : 'draft-contractor')?.focus();
      return;
    }
    const project: NewProject = {
      title: now.title.replace(/\s*\n\s*/g, ' ').trim(),
      pictures: now.pictures.flatMap((p) => p.key ?? []),
      description: now.description.trim(),
      status: now.status,
      owner: now.owner,
      diyEur,
      contractorEur,
      targetDate: now.targetDate,
      bestSeason: now.bestSeason,
    };
    const answer = await change<{ id: number; board: Board }>('POST', '/api/projects', project, {
      onError: () => {
        if (!blockedOffline()) toast('That didn’t save. Try again.');
        return true;
      },
    });
    setSaving(false);
    if (!answer) return;
    clearDraft();
    onAdded(answer.id);
  };

  return (
    <>
      <Page className="add1" label="New project" onClose={onClose}>
        <div className="ph2">
          <IconButton icon="x" label="Close" onClick={onClose} />
          <h2>New project</h2>
        </div>
        <div className="scro">
          <div className="body">
            <GrowingText
              ref={title}
              className="ttl"
              placeholder="What do you want to do?"
              aria-label="Title"
              aria-describedby="title-error"
              enterKeyHint="done"
              maxLength={200}
              value={d.title}
              onChange={(e) => {
                setError('');
                setDraft({ title: e.target.value });
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                void save();
              }}
            />
            <p className="err" id="title-error" role="alert">
              {error}
            </p>
            <span className="lb">Picture, if you have one</span>
            <div className="ways">
              {d.pictures.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className={`got ${p.key ? '' : 'sending'}`}
                  aria-label={p.key ? 'Remove this picture' : 'Getting the picture…'}
                  disabled={!p.key}
                  onClick={() => setDraft({ pictures: d.pictures.filter((x) => x.id !== p.id) })}
                >
                  <img src={p.preview} alt="" />
                  <Icon name={p.key ? 'x' : 'clock'} />
                </button>
              ))}
              <Pickers onFiles={addFiles} />
              <button type="button" onClick={() => !blockedOffline() && setLink(true)}>
                <Icon name="link" />
                Link
              </button>
            </div>
            <button type="button" className="more" aria-expanded={d.more} onClick={() => setDraft({ more: !d.more })}>
              <Icon name="down" />
              {d.more ? 'Fewer details' : 'Add more details'}
            </button>
            {d.more && (
              <>
                <label className="lb" htmlFor="draft-description">
                  Description
                </label>
                <GrowingText className="box" id="draft-description" rows={2} value={d.description} onChange={(e) => setDraft({ description: e.target.value })} />
                <span className="lb">Status</span>
                <div className="chs">
                  {ProjectStatus.options.map((s) => (
                    <Chip key={s} on={d.status === s} onClick={() => setDraft({ status: s })}>
                      {STATUS[s]}
                    </Chip>
                  ))}
                </div>
                <span className="lb">Owner</span>
                <OwnerChips value={d.owner} onPick={(owner) => setDraft({ owner })} />
                <div className="two" style={{ marginTop: 18 }}>
                  <label>
                    Doing it ourselves
                    <input id="draft-diy" inputMode="text" autoComplete="off" placeholder="€" value={d.diy} onChange={(e) => setDraft({ diy: e.target.value })} />
                  </label>
                  <label>
                    With a contractor
                    <input
                      id="draft-contractor"
                      inputMode="text"
                      autoComplete="off"
                      placeholder="€"
                      value={d.contractor}
                      onChange={(e) => setDraft({ contractor: e.target.value })}
                    />
                  </label>
                </div>
                <label className="lb" htmlFor="draft-date">
                  Target date
                </label>
                <DateBox id="draft-date" value={d.targetDate} onPick={(targetDate) => setDraft({ targetDate })} />
                <span className="lb">Best season</span>
                <SeasonChips value={d.bestSeason} onPick={(bestSeason) => setDraft({ bestSeason })} />
              </>
            )}
          </div>
        </div>
        <div className="ft">
          <button type="button" className="go" disabled={saving} onClick={() => void save()}>
            {saving && d.pictures.some((p) => !p.key) ? 'Getting the picture…' : 'Add project'}
          </button>
        </div>
      </Page>
      {link && (
        <LinkSheet
          onClose={() => setLink(false)}
          onPicture={(p) => {
            addStaged(p.key);
            setLink(false);
          }}
        />
      )}
    </>
  );
}
