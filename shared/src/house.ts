// About the house: the questions in Settings, the answers, and what they tell Claude.
import { z } from 'zod';

export type Part =
  | { label: string; /** What Claude gets to read, before the answer. */ fact: string; options: string[]; many?: boolean }
  | { label: string; fact: string; unit: string };

export interface Question {
  key: string;
  name: string;
  ask: string;
  parts: Part[];
  example: string;
}

/** Keys are in the database: never change one. Parts and options may only be added at the end. */
export const QUESTIONS: Question[] = [
  {
    key: 'year',
    name: 'Year built',
    ask: 'When was the house built?',
    parts: [{ label: '', fact: 'Year built', options: ['Before 1850', '1850–1914', '1915–1970', 'After 1970', 'Not sure'] }],
    example: 'The back was added in 1985',
  },
  {
    key: 'type',
    name: 'Type',
    ask: 'What kind of house is it?',
    parts: [
      { label: 'Type', fact: 'Type of house', options: ['House', 'Townhouse'] },
      { label: 'Neighbours', fact: 'Neighbours', options: ['Detached', 'Joined on one side', 'Joined on both sides'] },
    ],
    example: 'The garage touches the neighbour’s',
  },
  {
    key: 'size',
    name: 'Living area',
    ask: 'How big is it?',
    parts: [
      { label: 'Living area', fact: 'Living area', unit: 'm²' },
      { label: 'Floors', fact: 'Number of floors', options: ['1', '2', '3', '4 or more'] },
    ],
    example: 'The cellar is extra',
  },
  {
    key: 'walls',
    name: 'Walls',
    ask: 'What are the walls made of?',
    parts: [{ label: '', fact: 'Wall material', options: ['Stone', 'Brick', 'Block', 'Other'], many: true }],
    example: 'Stone at the front, block at the back',
  },
  {
    key: 'roof',
    name: 'Roof',
    ask: 'What is the roof like?',
    parts: [
      { label: 'Covering', fact: 'Roof covering', options: ['Tiles', 'Slate', 'Flat', 'Not sure'] },
      { label: 'Area, roughly', fact: 'Roof area', unit: 'm²' },
      { label: 'Insulation today', fact: 'Roof insulation today', options: ['None', 'Some', 'Good', 'Not sure'] },
    ],
    example: 'Old glass wool on the attic floor only',
  },
  {
    key: 'heating',
    name: 'Heating and hot water',
    ask: 'How do you heat?',
    parts: [
      { label: 'Heating', fact: 'Heating', options: ['Gas', 'Oil', 'Electric', 'Heat pump', 'Wood'], many: true },
      { label: 'Hot water', fact: 'Hot water', options: ['Electric tank', 'Boiler', 'Solar', 'Not sure'] },
    ],
    example: 'The stove heats the ground floor',
  },
  {
    key: 'garden',
    name: 'Garden or land',
    ask: 'How big is the garden?',
    parts: [
      { label: 'Area, roughly', fact: 'Garden area', unit: 'm²' },
      { label: '', fact: 'Garden', options: ['No garden'] },
    ],
    example: 'Two terraces, with a wall between them',
  },
  {
    key: 'deliveries',
    name: 'Deliveries',
    ask: 'What can reach the house?',
    parts: [{ label: '', fact: 'Largest thing that can reach the house for deliveries', options: ['Truck', 'Van', 'On foot only'] }],
    example: 'Vans only before 10 in the morning',
  },
  {
    key: 'protected',
    name: 'Protected area',
    ask: 'Near a monument, or in a protected area?',
    parts: [{ label: '', fact: 'Near a protected monument or in a protected area', options: ['Yes', 'No', 'Don’t know'] }],
    example: 'The cathedral is 200 m away',
  },
  {
    key: 'attic',
    name: 'Under the roof',
    ask: 'Is the space under the roof lived in?',
    parts: [{ label: '', fact: 'Space under the roof', options: ['Lived in', 'Partly lived in', 'Not lived in', 'Not sure'] }],
    example: 'One bedroom, the rest is storage',
  },
  {
    key: 'skills',
    name: 'What you do yourselves',
    ask: 'What are you happy to do yourselves?',
    parts: [{ label: '', fact: 'Work the owners are happy to do themselves', options: ['Painting', 'Carpentry', 'Plumbing', 'Electrics', 'Masonry'], many: true }],
    example: 'Small plumbing only, no gas',
  },
];

/** Per part: the options picked, or the number typed. */
const Picks = z.array(z.array(z.string().trim().min(1).max(60)).max(10)).max(5);
export const Answer = z.object({ picks: Picks, words: z.string(), skipped: z.boolean() });
export type Answer = z.infer<typeof Answer>;
export const NewAnswer = z.strictObject({ picks: Picks, words: z.string().trim().max(1000), skipped: z.boolean().default(false) });

/** Something learned from a corrected guess. */
export const LearnedFact = z.object({ id: z.number(), label: z.string(), value: z.string(), unit: z.string().nullable() });
export type LearnedFact = z.infer<typeof LearnedFact>;
export const House = z.object({ answers: z.record(z.string(), Answer), facts: z.array(LearnedFact) });
export type House = z.infer<typeof House>;

export const hasAnswer = (a: Pick<Answer, 'picks' | 'words'> | undefined) => !!a && (a.picks.some((p) => p.length) || !!a.words.trim());
/** Answered or skipped. */
export const dealtWith = (a: Answer | undefined) => !!a && (a.skipped || hasAnswer(a));
/** Estimates say "rough" until every question is. */
export const isRough = (house: House) => QUESTIONS.some((q) => !dealtWith(house.answers[q.key]));

/** In one line, such as "Tiles, 95 m², some". */
export function inShort(q: Question, a: Pick<Answer, 'picks'>): string {
  const all = q.parts.flatMap((part, i) =>
    (a.picks[i] ?? []).map((x) => ('unit' in part ? `${x} ${part.unit}` : part.label === 'Floors' ? `${x} ${x === '1' ? 'floor' : 'floors'}` : x)),
  );
  return all.map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)).join(', ');
}

const UNKNOWN = ['Not sure', 'Don’t know'];
/** What an answer tells Claude. "Not sure" tells nothing. */
export function factsIn(q: Question, a: Pick<Answer, 'picks' | 'words'>): { label: string; value: string; unit: string | null }[] {
  const facts = q.parts.flatMap((part, i) => {
    const picks = (a.picks[i] ?? []).filter((x) => !UNKNOWN.includes(x));
    return picks.length ? [{ label: part.fact, value: picks.join(', '), unit: 'unit' in part ? part.unit : null }] : [];
  });
  return a.words.trim() ? [...facts, { label: `${q.name}, in the owners’ words`, value: a.words.trim(), unit: null }] : facts;
}

/** Facts and guesses are the same thing when their names are. */
export const factKey = (label: string) => label.trim().toLowerCase().replace(/\s+/g, ' ');
