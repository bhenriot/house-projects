// Choices that appear both when adding a project and when changing one.
import { Helper, Person, Season } from '@house/shared';
import { useState } from 'react';
import { PEOPLE } from './format';
import { Chip } from './ui';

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

/** `contractor` is what this project calls them. */
export const HelperChips = ({ value, contractor, onPick }: { value: Helper[]; contractor: string; onPick: (who: Helper, on: boolean) => void }) => (
  <div className="chs">
    {Helper.options.map((who) => (
      <Chip key={who} on={value.includes(who)} onClick={() => onPick(who, !value.includes(who))}>
        {who === 'contractor' ? contractor : PEOPLE[who]}
      </Chip>
    ))}
  </div>
);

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
