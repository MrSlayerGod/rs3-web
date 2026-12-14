import { ByteReader, UnknownFormatError } from "./bytes.ts";

/**
 * Something an achievement asks for, in one of its groups. The values of all `ids` together must reach `value`; with
 * `bit` it is that bit of the only one which must be `value`. Quests and achievements must be complete.
 */
export interface Requirement { group: number; ids: number[]; value: number; name: string; bit?: number }
export const REQUIREMENTS = ["stats", "varps", "varbits", "varpBits", "varbitBits", "achievements", "quests"] as const;

type Requirements = Record<(typeof REQUIREMENTS)[number], Requirement[]>;

/** An achievement (index 57, docs/formats/interfaces.md §6). */
export interface AchievementType {
  name: string;
  /** by kind of account, 0 being the usual one */
  descriptions: Map<number, string>;
  category: number; subcategory: number; sprite: number; score: number; reward: string;
  members: boolean; removed: boolean; hidden: number;
  graceDay: number; unused: number;
  /** what must be so before it can be started, and what completes it */
  before: Requirements; requires: Requirements;
  /** how many requirements of each group are needed, and how many of the groups */
  needed: number[]; groups: number;
  /** which requirement tells the progress: its kind, group and place in the group */
  progress: { kind: number; group: number; index: number } | null;
}

const nothing = (): Requirements => ({ stats: [], varps: [], varbits: [], varpBits: [], varbitBits: [], achievements: [], quests: [] });

export function decodeAchievementType(data: Uint8Array): AchievementType {
  const r = new ByteReader(data);
  const type: AchievementType = {
    name: "", descriptions: new Map(), category: -1, subcategory: -1, sprite: -1, score: 0, reward: "", members: true, removed: false, hidden: 0, graceDay: 0, unused: -1,
    before: nothing(), requires: nothing(), needed: [1], groups: 1, progress: null,
  };
  const { before, requires } = type;
  const times = <T>(count: number, read: () => T): T[] => Array.from({ length: count }, read), list = <T>(read: () => T) => times(r.varU16(), read);
  const text = () => { r.u8(); return r.cstring(); }, id16 = () => r.u16(), id24 = () => r.u24();
  const sums = (value: () => number, id: () => number) => list((): Requirement => ({ group: r.u8(), value: value(), name: text(), ids: list(id) }));
  const bits = (id: () => number) => list((): Requirement => ({ group: r.u8(), ids: [id()], value: r.u8(), name: text(), bit: r.u8() }));
  const complete = (id: number): Requirement => ({ group: 0, ids: [id], value: 1, name: "" });
  const whole = () => list((): Requirement => ({ group: r.u8(), ids: [r.u16()], value: 1, name: "" }));
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: type.name = text(); break;
      case 2: type.descriptions = new Map(times(r.u8(), () => [r.u8(), text()])); break;
      case 3: type.category = r.u16(); break;
      case 4: type.sprite = r.varU32(); break;
      case 5: type.score = r.u8(); break;
      case 6: type.graceDay = r.u16(); break;
      case 7: type.reward = text(); break;
      case 8: before.stats = sums(() => r.u8(), id16); break;
      case 9: before.varps = sums(() => r.varU32(), id16); break;
      case 10: before.varbits = sums(() => r.varU32(), id16); break;
      case 11: before.achievements = list(id24).map(complete); break;
      case 12: requires.stats = sums(() => r.u8(), id16); break;
      case 13: requires.varps = sums(() => r.varU32(), id16); break;
      case 14: requires.varbits = sums(() => r.varU32(), id16); break;
      case 15: requires.achievements = whole(); break;
      case 16: type.subcategory = r.u16(); break;
      case 17: type.removed = true; break;
      case 18: type.hidden = r.u8(); break;
      case 19: type.members = false; break;
      case 21: requires.quests = whole(); break;
      case 20: before.quests = list(id24).map(complete); break;
      case 22: before.varpBits = bits(id16); break;
      case 23: requires.varpBits = bits(id16); break;
      case 24: before.varbitBits = bits(id16); break;
      case 25: requires.varbitBits = bits(id16); break;
      case 26: type.unused = r.u16(); break;
      case 27: break;
      case 28: list(() => r.varU16()); break; // these two: how many of `before`, in the way of 30 and 31 [I]
      case 29: r.u8(); break;
      case 30: type.needed = list(() => r.varU16()); break;
      case 31: type.groups = r.u8(); break;
      case 32: type.progress = { kind: r.u8(), group: r.u8(), index: r.u8() }; break;
      case 33: before.varbits = sums(() => r.varU32(), id24); break;
      case 34: before.varbitBits = bits(id24); break;
      case 35: requires.varbits = sums(() => r.varU32(), id24); break;
      case 36: requires.varbitBits = bits(id24); break;
      default: throw new UnknownFormatError("achievement", `opcode ${op} at ${r.pos - 1}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("achievement", `${r.remaining} trailing bytes`);
  return type;
}
