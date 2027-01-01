import { z } from 'zod';

export const Person = z.enum(['boris', 'mui']);
export type Person = z.infer<typeof Person>;

export const ProjectStatus = z.enum(['idea', 'planned', 'doing', 'done']);
export type ProjectStatus = z.infer<typeof ProjectStatus>;

/** Who wrote a field Claude can fill. Claude may only fill 'empty' and replace 'claude'. */
export const WrittenBy = z.enum(['empty', 'claude', 'person', 'cleared']);
export type WrittenBy = z.infer<typeof WrittenBy>;
