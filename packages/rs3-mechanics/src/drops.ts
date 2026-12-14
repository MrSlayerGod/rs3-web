/** Independent tables, with a single mutually exclusive draw within each table. */
export interface DropRow {
  item?: number; name: string; least: number; most: number; chance?: number;
  table: string; condition?: string; unresolved?: string;
  beginner?: boolean;
}
export interface DropContext {
  totalLevel: number;
  owns(item: number): boolean;
  received(item: number): boolean;
  receivedNow(item: number): void;
}
/** DOCUMENTED: Template:BeginnerWeaponsDropLines, revision 36720860. */
export function beginnerChance(total: number, received: boolean, ownsOther: boolean) {
  if (received) return (ownsOther ? 2 : 1) / 200;
  if (total > 2600) return 0;
  // Guaranteed below 76; each following 25-level band adds one, capped at the documented 101.
  const denominator = total < 76 ? 1 : Math.min(101, 2 + Math.floor((total - 76) / 25));
  return Math.min(1, (ownsOther ? 2 : 1) / denominator);
}
export function rollDrops(rows: readonly DropRow[], context: DropContext, random: () => number) {
  const result: { id: number; amount: number }[] = [], tables = new Map<string, DropRow[]>();
  const give = (r: DropRow) => {
    if (r.item === undefined) return;
    result.push({ id: r.item, amount: r.least + Math.floor(random() * (r.most - r.least + 1)) });
    if (r.beginner) context.receivedNow(r.item);
  };
  for (const r of rows) {
    if (r.unresolved || r.condition || r.chance === undefined) continue;
    if (r.table === "always") { give(r); continue; }
    if (r.beginner) {
      if (random() < beginnerChance(context.totalLevel, context.received(r.item!), context.owns(r.item === 1381 ? 19830 : 1381))) give(r);
      continue;
    }
    tables.set(r.table, [...tables.get(r.table) ?? [], r]);
  }
  for (const table of tables.values()) {
    let roll = random();
    for (const r of table) if ((roll -= r.chance!) < 0) { give(r); break; }
  }
  return result;
}
