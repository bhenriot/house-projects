import type { Helper, Project, ProjectStatus } from '@house/shared';

export const STATUS: Record<ProjectStatus, string> = { idea: 'Idea', planned: 'Planned', doing: 'Doing', done: 'Done' };
export const PEOPLE = { boris: 'Boris', mui: 'Mui' } as const;

/** In full under 1,000, then as k with at most one decimal. */
export const euros = (n: number) => '€' + (n >= 1000 ? `${Math.round(n / 100) / 10}k` : n);

/**
 * "€4k–9k" for two figures, "~€120" for one, "" for none. Claude's are in parentheses: "(€4k–9k)", "(~€120)", and
 * "€4k–(9k)" when only the higher one is Claude's.
 */
export function budget(p: Pick<Project, 'diyEur' | 'contractorEur' | 'diyBy' | 'contractorBy'>): string {
  const costs = [
    { eur: p.diyEur, claude: p.diyBy === 'claude' },
    { eur: p.contractorEur, claude: p.contractorBy === 'claude' },
  ].flatMap(({ eur, claude }) => (eur === null ? [] : [{ eur, text: euros(eur), claude }]));
  costs.sort((a, b) => a.eur - b.eur);
  const [low, high] = costs;
  const mark = (text: string, claude: boolean) => (claude ? `(${text})` : text);
  if (!low) return '';
  if (!high || high.text === low.text) return mark(`~${low.text}`, costs.every((c) => c.claude));
  const top = high.text.slice(1);
  return low.claude && high.claude ? `(${low.text}–${top})` : `${mark(low.text, low.claude)}–${mark(top, high.claude)}`;
}

/** What someone typed as a cost: 1200, 1,200, 1.2k, €1200. Null when empty, undefined when it isn't a cost. */
export function readEuros(typed: string): number | null | undefined {
  let s = typed.toLowerCase().replace(/[€\s]/g, '');
  if (!s) return null;
  const thousands = s.endsWith('k');
  if (thousands) s = s.slice(0, -1);
  // A comma or dot before exactly three digits groups thousands; otherwise it's a decimal.
  else s = s.replace(/[.,](?=\d{3}(?!\d))/g, '');
  s = s.replace(',', '.');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return undefined;
  const value = Math.round(Number(s) * (thousands ? 1000 : 1));
  return value <= 10_000_000 ? value : undefined;
}

export const inWords = (f: { value: string; unit: string | null }) => (f.unit ? `${f.value} ${f.unit}` : f.value);
export const an = (word: string) => (/^[aeiou]/i.test(word) ? 'an ' : 'a ') + word.toLowerCase();
export const contractor = (p: Pick<Project, 'contractorLabel'>) => p.contractorLabel || 'Contractor';
export const nameOf = (who: Helper, p: Pick<Project, 'contractorLabel'>) => (who === 'contractor' ? contractor(p) : PEOPLE[who]);

/** "15 January", with the year when it isn't this one. */
export function day(date: string, now = new Date()): string {
  const sameYear = date.slice(0, 4) === String(now.getFullYear());
  return new Date(`${date}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(!sameYear && { year: 'numeric' }) });
}

/** "Today", "Yesterday", "28 December" */
export function ago(moment: string, now = new Date()): string {
  const local = (d: Date) => d.toLocaleDateString('sv');
  const date = local(new Date(moment));
  if (date === local(now)) return 'Today';
  return date === local(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)) ? 'Yesterday' : day(date, now);
}

/** "By 15 January, best in autumn" */
export function when(p: Pick<Project, 'targetDate' | 'bestSeason'>): string {
  const season = p.bestSeason && (p.targetDate ? 'best in ' : 'Best in ') + p.bestSeason;
  return [p.targetDate && `By ${day(p.targetDate)}`, season].filter(Boolean).join(', ') || 'No date';
}

/** "Boris’s project, with Mui and a roofer" */
export function folk(p: Pick<Project, 'owner' | 'helpers' | 'contractorLabel'>): string {
  const helpers = p.helpers.filter((h) => h !== p.owner).map((h) => (h === 'contractor' ? an(contractor(p)) : PEOPLE[h]));
  const last = helpers.pop();
  const list = helpers.length ? `${helpers.join(', ')} and ${last}` : last;
  return (p.owner ? `${PEOPLE[p.owner]}’s project` : 'No owner yet') + (list ? `, with ${list}` : '');
}
