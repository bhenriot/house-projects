// Types and zod schemas shared by server and web.
import { z } from 'zod';

export const Person = z.enum(['boris', 'mui']);
export type Person = z.infer<typeof Person>;

export const ProjectStatus = z.enum(['idea', 'planned', 'doing', 'done']);
export type ProjectStatus = z.infer<typeof ProjectStatus>;

/** Who wrote a field Claude can fill. Claude may only fill 'empty' and replace 'claude'. */
export const WrittenBy = z.enum(['empty', 'claude', 'person', 'cleared']);
export type WrittenBy = z.infer<typeof WrittenBy>;

const Check = z.object({ ok: z.boolean(), detail: z.string() });
export const Health = z.object({ ok: z.boolean(), version: z.string(), database: Check, claude: Check });
export type Health = z.infer<typeof Health>;

/** One thing Claude assumed. `house` facts, once corrected, are reused for every project; `project` facts aren't. */
export const Assumption = z.object({
  label: z.string().trim().min(1).max(80).describe('What it is, such as "Roof area". No number in it.'),
  value: z.string().trim().min(1).max(120).describe('The value alone, such as "80" or "blown glass wool"'),
  unit: z.string().trim().max(20).nullable().describe('Such as "m²", "cm", "€/m²"; null when there is none'),
  about: z.enum(['house', 'project']).describe('house: true of the house whatever the project. project: only for this one.'),
});
export type Assumption = z.infer<typeof Assumption>;

const Cost = z.object({
  eur: z.number().int().positive().max(1_000_000).nullable().describe('Euros including VAT, rounded; null when unrealistic'),
  note: z.string().trim().min(1).max(400).describe('How the figure was worked out, or why there is none'),
});

export const Source = z.object({ title: z.string().trim().min(1).max(300), url: z.url({ protocol: /^https?$/ }) });
export type Source = z.infer<typeof Source>;

/** What Claude returns for a project. */
export const Estimate = z.object({
  description: z.string().trim().min(1).max(600),
  steps: z.array(z.string().trim().min(1).max(160)).min(1).max(10),
  diy: Cost,
  contractor: Cost,
  assumptions: z.array(Assumption).min(1).max(10),
  sources: z.array(Source).max(8),
});
export type Estimate = z.infer<typeof Estimate>;

export const Fact = z.object({ label: z.string().min(1), value: z.string().min(1), unit: z.string().nullable().default(null) });
export type Fact = z.infer<typeof Fact>;
