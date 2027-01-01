// The board as the server sends it, and what the app may send back.
import { z } from 'zod';
import { House } from './house.js';
import { Person, ProjectStatus, WrittenBy } from './common.js';

export const Season = z.enum(['spring', 'summer', 'autumn', 'winter']);
export type Season = z.infer<typeof Season>;
export const Helper = z.enum(['boris', 'mui', 'contractor']);
export type Helper = z.infer<typeof Helper>;

export const Picture = z.object({ id: z.number(), key: z.string(), width: z.number().nullable(), height: z.number().nullable() });
export type Picture = z.infer<typeof Picture>;

export const Step = z.object({
  id: z.number(),
  text: z.string(),
  done: z.boolean(),
  person: Helper.nullable(),
  dueDate: z.string().nullable(),
});
export type Step = z.infer<typeof Step>;

export const Comment = z.object({
  id: z.number(),
  author: Person,
  text: z.string(),
  /** Moment in UTC, such as 2027-01-01T12:00:00Z. */
  at: z.string(),
  edited: z.boolean(),
});
export type Comment = z.infer<typeof Comment>;

/** What Claude is doing for a project. `again`: it will try again by itself. */
export const ClaudeWork = z.object({
  kind: z.enum(['fill', 'reestimate']),
  state: z.enum(['working', 'limit', 'failed']),
  again: z.boolean(),
});
export type ClaudeWork = z.infer<typeof ClaudeWork>;

/** Something Claude assumed, or a correction of it. */
export const Guess = z.object({
  label: z.string(),
  value: z.string(),
  unit: z.string().nullable(),
  about: z.enum(['house', 'project']),
  fromYou: z.boolean(),
  /** What the costs on the page were worked out with, when that's something else. */
  costsUse: z.string().nullable(),
});
export type Guess = z.infer<typeof Guess>;

/** Behind Claude's costs. */
export const CostBasis = z.object({
  guesses: z.array(Guess),
  sources: z.array(z.object({ title: z.string(), url: z.string() })),
  diyNote: z.string(),
  contractorNote: z.string(),
  /** A new figure from Claude, beside one a person typed. */
  diyOffer: z.number().nullable(),
  contractorOffer: z.number().nullable(),
});
export type CostBasis = z.infer<typeof CostBasis>;

export const Project = z.object({
  id: z.number(),
  /** Place on the board, from 1. Null when done. */
  number: z.number().nullable(),
  title: z.string(),
  status: ProjectStatus,
  owner: Person.nullable(),
  helpers: z.array(Helper),
  /** What the contractor is called in this project. Null means "Contractor". */
  contractorLabel: z.string().nullable(),
  description: z.string().nullable(),
  descriptionBy: WrittenBy,
  steps: z.array(Step),
  stepsBy: WrittenBy,
  diyEur: z.number().nullable(),
  diyBy: WrittenBy,
  contractorEur: z.number().nullable(),
  contractorBy: WrittenBy,
  targetDate: z.string().nullable(),
  bestSeason: Season.nullable(),
  /** The first one is the main picture. */
  pictures: z.array(Picture),
  /** Null when there's nothing to say about it. */
  claude: ClaudeWork.nullable().default(null),
  /** Null until Claude has made an estimate. */
  basis: CostBasis.nullable().default(null),
  /** Oldest first. */
  comments: z.array(Comment).default([]),
  /** Id of the newest comment each person has seen. */
  read: z.object({ boris: z.number(), mui: z.number() }).default({ boris: 0, mui: 0 }),
});
export type Project = z.infer<typeof Project>;

/**
 * Everything on the board. Every change answers with this, so the app never has to guess what else moved.
 * `rev` only grows: an answer with a lower one than the app already has is old news.
 */
export const Board = z.object({
  rev: z.number(),
  /** Numbered projects in their order, then the done ones, newest first. */
  projects: z.array(Project),
  house: House.default({ answers: {}, facts: [] }),
});
export type Board = z.infer<typeof Board>;

const Title = z.string().trim().min(1).max(200);
const Day = z.iso.date();
const Euros = z.number().int().min(0).max(10_000_000);
const Description = z.string().trim().max(5000);
const Label = z.string().trim().max(60);
const StepText = z.string().trim().min(1).max(500);
const Helpers = z.strictObject({ boris: z.boolean().optional(), mui: z.boolean().optional(), contractor: z.boolean().optional() });

/** One or more fields. Only those sent are touched. An empty text or null cost means the person cleared it. */
export const ProjectPatch = z.strictObject({
  title: Title.optional(),
  status: ProjectStatus.optional(),
  owner: Person.nullable().optional(),
  /** Only the people sent change, so two people can tick different names at once. */
  helpers: Helpers.optional(),
  contractorLabel: Label.nullable().optional(),
  description: Description.optional(),
  diyEur: Euros.nullable().optional(),
  contractorEur: Euros.nullable().optional(),
  targetDate: Day.nullable().optional(),
  bestSeason: Season.nullable().optional(),
  /** Undo of "done": back to the old place instead of last. */
  keepPlace: z.boolean().optional(),
});
export type ProjectPatch = z.infer<typeof ProjectPatch>;

export const NewProject = ProjectPatch.omit({ keepPlace: true }).extend({
  title: Title,
  steps: z.array(StepText).max(100).optional(),
  /** Keys of pictures already sent to POST /api/pictures. The first becomes the main one. */
  pictures: z.array(z.string()).max(50).optional(),
});
export type NewProject = z.infer<typeof NewProject>;

/** To place `number`, counted from 1. Too high means last. */
export const Move = z.strictObject({ number: z.number().int().min(1) });
export type Move = z.infer<typeof Move>;

export const NewStep = z.strictObject({ text: StepText });
export const StepPatch = z.strictObject({
  text: StepText.optional(),
  done: z.boolean().optional(),
  person: Helper.nullable().optional(),
  dueDate: Day.nullable().optional(),
});
export type StepPatch = z.infer<typeof StepPatch>;

const CommentText = z.string().trim().min(1).max(5000);
export const NewComment = z.strictObject({ author: Person, text: CommentText });
/** Who is asking. Only the author may change a comment. */
export const ByPerson = z.strictObject({ author: Person });
export const MarkRead = z.strictObject({ person: Person, last: z.number().int().positive() });

const FactValue = z.string().trim().min(1).max(200);
/** `label` is the guess's own name, as Claude gave it. */
export const Correction = z.strictObject({ label: z.string().min(1).max(200), value: FactValue });
export const FactPatch = z.strictObject({ value: FactValue });
export const OfferAnswer = z.strictObject({ cost: z.enum(['diy', 'contractor']), use: z.boolean() });

export const PictureLink = z.strictObject({ url: z.url({ protocol: /^https?$/ }).max(4000) });
export const AddPicture = z.strictObject({ key: z.string() });
/** A picture that was sent but isn't part of a project yet. */
export const StagedPicture = z.object({ key: z.string(), width: z.number(), height: z.number() });
export type StagedPicture = z.infer<typeof StagedPicture>;
