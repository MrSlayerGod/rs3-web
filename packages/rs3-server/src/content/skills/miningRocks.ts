import type { Pickaxe } from "../../../../rs3-mechanics/src/mining.ts";
import type { Rs3ItemRecord } from "../../../../rs3-formats/src/itemRecords.ts";
import { definitions } from "../../definitions.ts";
import type { GameData } from "../../gameData.ts";

/** A kind of rock: copper, coal, precious gems. */
export interface Rock {
  rock: string;
  /** its row in the cache's table of rocks, which has what it gives */
  row: number;
  hardness: number;
  /** the damage that gives an ore */
  durability: number;
  /** experience for a point of damage, times 0.4 */
  xp: number;
  /** varbit that keeps how far a player is with the next ore */
  progress?: number;
  /** ores for each time it is worked through; 1 when left out */
  amount?: number;
  best?: boolean;
  /** Mining level from which it gives geodes */
  geodesFrom?: number;
  /** only rocks with core ores have these: the levels at which they give more critical swings, better rockertunities, double ores and geodes */
  core?: { criticals: number[]; rockertunities: number[]; doubles: number[]; geodes: number[] };
  locs: number[];
}
export const ROCKS: readonly Rock[] = definitions<Rock>("wiki/rocks");
export const rockNamed = (name: string): Rock => {
  const rock = ROCKS.find((r) => r.rock === name);
  if (!rock) throw new Error(`there is no rock "${name}" in data/rs3/wiki/rocks.json`);
  return rock;
};

/** Something a rock can give, from which level, and how likely beside the others. */
export interface Ore { item: number; level: number; weight: number }
/** Column of the table of rocks. DOCUMENTED: cache 20261212, table 34; the weights of the gem rocks add up to 100. */
const ORES = 3;
export function oresOf(data: GameData, { row }: Rock): Ore[] {
  const values = data.column(row, ORES).map(Number), ores: Ore[] = [];
  for (let i = 0; i + 2 < values.length; i += 3) ores.push({ item: values[i], level: values[i + 1], weight: values[i + 2] });
  return ores;
}
/** UNRESOLVED: what becomes of the chance of a gem the player's level is too low for; here it goes to the others. */
export function pickOre({ best }: Rock, ores: readonly Ore[], random: () => number): Ore {
  if (best) return ores[ores.length - 1];
  let left = random() * ores.reduce((sum, o) => sum + o.weight, 0);
  return ores.find((o) => (left -= o.weight) < 0) ?? ores[ores.length - 1];
}

/** Item param with the row of the cache's table of pickaxes: penetration, least damage, and what chance adds at most. DOCUMENTED: cache 20261212, table 36. */
const STATS = 7796, Column = { penetration: 0, least: 1, extra: 2 };
export function pickaxeOf(data: GameData, { params }: Rs3ItemRecord): Pickaxe | undefined {
  const row = params[STATS], at = (column: number) => Number(data.column(Number(row), column)[0] ?? 0);
  return row === undefined ? undefined : { penetration: at(Column.penetration), least: at(Column.least), most: at(Column.least) + at(Column.extra) };
}

/** How the player is seen swinging it, also when out of stamina. */
interface Looks { swing: number; tired: number }
const LOOKS = new Map(definitions<Looks & { items: number[] }>("mechanics/pickaxes").flatMap(({ items, ...looks }) => items.map((item) => [item, looks] as const)));
export const looksOf = (pickaxe: number): Looks | undefined => LOOKS.get(pickaxe);
