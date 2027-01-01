// What the project page says about Claude's work.
import type { CostBasis as Basis, Guess, Project } from '@house/shared';
import { useState } from 'react';
import { answerOffer, askClaude, correctGuess, reestimate, tryNow } from './actions';
import { an, contractor, euros, inWords } from './format';
import { ValueForm } from './Settings';
import { blockedOffline } from './store';
import { Icon, Sheet } from './ui';

const isOpen = (by: Project['diyBy']) => by === 'empty' || by === 'cleared';

/** It didn't work now. */
function Later({ project: p }: { project: Project }) {
  const claude = p.claude!;
  return (
    <div className="ask">
      <b>Estimate later.</b> {claude.state === 'limit' ? 'Claude has reached its limit for now.' : 'Claude couldn’t finish this one.'}
      {claude.again && ' It tries again by itself.'}
      <div className="bts">
        <button type="button" className="go" onClick={() => void tryNow(p)}>
          Try now
        </button>
      </div>
    </div>
  );
}

/** Under the description: busy, later, or a button when something is empty. */
export function ClaudeNote({ project: p }: { project: Project }) {
  const { claude } = p;
  if (claude?.state === 'working')
    return claude.kind === 'fill' ? (
      <p className="by wt run" style={{ marginTop: 8 }}>
        <Icon name="clock" />
        Claude is filling in what’s empty. You can carry on.
      </p>
    ) : null;
  // A re-estimate is about the costs: see CostBasis.
  if (claude) return claude.kind === 'fill' ? <Later project={p} /> : null;
  if (p.status === 'done' || ![p.descriptionBy, p.stepsBy, p.diyBy, p.contractorBy].some(isOpen)) return null;
  return (
    <button type="button" className="in" onClick={() => void askClaude(p)}>
      Fill in with Claude
    </button>
  );
}

/** More guesses than this stay folded. */
const SHORT = 3;

/** Under the costs: what Claude assumed, corrections, its new figures, and where the prices come from. */
export function CostBasis({ project: p }: { project: Project }) {
  const [guess, setGuess] = useState<Guess | null>(null);
  const [all, setAll] = useState(false);
  const [sources, setSources] = useState(false);
  const { basis, claude } = p;
  if (!basis) return null;
  const again = claude?.kind === 'reestimate';
  const offers = ([['diy', basis.diyOffer, p.diyEur, 'doing it ourselves'], ['contractor', basis.contractorOffer, p.contractorEur, an(contractor(p))]] as const).filter(([, offer]) => offer !== null);
  // Two typed costs have nothing to do with Claude's guesses any more.
  const ours = p.diyBy !== 'claude' && p.contractorBy !== 'claude' && !offers.length;
  const guesses = ours ? basis.guesses.filter((g) => g.fromYou) : basis.guesses;
  const shown = all || guesses.length <= SHORT + 1 ? guesses : guesses.slice(0, SHORT);
  const behind = guesses.filter((g) => g.costsUse !== null);
  const old = behind.length === 1 && behind[0]!.costsUse!.length <= 24 ? behind[0]!.costsUse : null;
  return (
    <>
      {offers.map(([cost, offer, mine, how]) => (
        <div className="ask" key={cost}>
          <b>Claude now says {euros(offer!)}</b> for {how}. {mine !== null && `Yours is ${euros(mine)}.`}
          <div className="bts">
            <button type="button" className="go" onClick={() => void answerOffer(p, cost, true)}>
              Use {euros(offer!)}
            </button>
            <button type="button" className="ch" onClick={() => void answerOffer(p, cost, false)}>
              Keep mine
            </button>
          </div>
        </div>
      ))}
      {shown.length > 0 && (
        <ul className="guesses">
          {shown.map((g) => (
            <li className="btw" key={g.label}>
              <span>{g.fromYou ? `${g.label}: ${inWords(g)}, from you` : `Claude assumed ${g.label.charAt(0).toLowerCase()}${g.label.slice(1)}: ${inWords(g)}`}</span>
              <button type="button" className="in" aria-label={`Change ${g.label}`} onClick={() => !blockedOffline() && setGuess(g)}>
                Change
              </button>
            </li>
          ))}
        </ul>
      )}
      {shown.length < guesses.length && (
        <div>
          <button type="button" className="in" onClick={() => setAll(true)}>
            Show {guesses.length - shown.length} more guesses
          </button>
        </div>
      )}
      {again && claude.state === 'working' && (
        <p className="by wt run">
          <Icon name="clock" />
          {behind.length === 1 && inWords(behind[0]!).length <= 24 ? `Estimating again with ${inWords(behind[0]!)}` : 'Estimating again'}
        </p>
      )}
      {again && claude.state !== 'working' && <Later project={p} />}
      {behind.length > 0 && !claude && p.status !== 'done' && (
        <div className="ask">
          {old ? `The costs still use ${old}.` : 'The costs don’t use your corrections yet.'}
          <div className="bts">
            <button type="button" className="go" onClick={() => void reestimate(p)}>
              Re-estimate
            </button>
          </div>
        </div>
      )}
      {!ours && (
        <div>
          <button type="button" className="in" onClick={() => setSources(true)}>
            {basis.sources.length > 1 ? `See the ${basis.sources.length} price sources` : basis.sources.length ? 'See the price source' : 'See how Claude got here'}
          </button>
        </div>
      )}
      {sources && <SourcesSheet project={p} basis={basis} onClose={() => setSources(false)} />}
      {guess && (
        <Sheet title={guess.label} onClose={() => setGuess(null)}>
          <ValueForm
            label={guess.label}
            value={guess.value}
            unit={guess.unit}
            note={
              <p className="by" style={{ margin: '10px 0 2px' }}>
                {guess.about === 'house' ? 'This is about the house, so it’s saved for future projects too.' : 'This stays with this project.'}
              </p>
            }
            onClose={() => setGuess(null)}
            onSave={(value) => correctGuess(p, guess, value)}
          />
        </Sheet>
      )}
    </>
  );
}

function SourcesSheet({ project: p, basis, onClose }: { project: Project; basis: Basis; onClose: () => void }) {
  return (
    <Sheet title={basis.sources.length ? 'Price sources' : 'Claude’s costs'} onClose={onClose}>
      {basis.sources.map((s) => (
        <a className="opt" key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">
          <span>
            {s.title}
            <small>{new URL(s.url).hostname.replace(/^www\./, '')}</small>
          </span>
        </a>
      ))}
      {basis.sources.length > 0 && <p className="by">Found by Claude’s web search. Prices there may have changed since.</p>}
      <span className="lb">How Claude worked it out, before rounding up</span>
      <p className="note">
        <b>Doing it ourselves:</b> {basis.diyNote}
      </p>
      <p className="note">
        <b>With {an(contractor(p))}:</b> {basis.contractorNote}
      </p>
    </Sheet>
  );
}
