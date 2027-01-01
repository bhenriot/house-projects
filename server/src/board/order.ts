/** A row in a list someone can reorder. Hidden rows (deleted, done) keep their place so undo can bring them back to it. */
export interface Row {
  id: number;
  visible: boolean;
}

/**
 * The whole list with `id` moved to visible place `number` (from 1, too high means last).
 * Always returns every row exactly once, whatever was asked, so two people moving things at once can't break the order.
 */
export function moved(rows: Row[], id: number, number: number): number[] {
  const from = rows.findIndex((r) => r.id === id);
  if (from < 0) return rows.map((r) => r.id);
  const now = rows.slice(0, from).filter((r) => r.visible).length + 1;
  const rest = rows.filter((r) => r.id !== id);
  const visible = rest.filter((r) => r.visible);
  const to = Math.min(Math.max(1, number), visible.length + 1);
  const ids = rest.map((r) => r.id);
  if (to === now) return rows.map((r) => r.id);
  // Next to the row it was dropped beside: in front of it going up, behind it going down.
  const at = to < now ? ids.indexOf(visible[to - 1]!.id) : ids.indexOf(visible[to - 2]!.id) + 1;
  ids.splice(at, 0, id);
  return ids;
}
