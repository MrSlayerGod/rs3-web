import { ByteReader, UnknownFormatError } from "./bytes.ts";
import { readParams, type Params } from "./configParts.ts";

/** Config group (index 2) with one file per quest. */
export const QUEST_CONFIG_GROUP = 35;

/** A variable that tells how far the player is: started from one value, done from another. */
export interface QuestProgress { kind: "varp" | "varbit"; id: number; started: number; done: number }
export interface QuestType {
  name: string;
  /** the name to sort it by, without "The" in front */
  sortName: string;
  progress: QuestProgress[];
  type: number; difficulty: number; members: boolean; points: number;
  questsNeeded: number[]; statsNeeded: { skill: number; level: number }[]; pointsNeeded: number;
  sprite: number;
  /** where it can begin */
  starts: { x: number; y: number; plane: number }[];
  params: Params;
}

/** Layout [C, 952 client]. Fields that nothing reads yet are skipped. */
export function decodeQuestType(data: Uint8Array): QuestType {
  const r = new ByteReader(data);
  const quest: QuestType = { name: "", sortName: "", progress: [], type: 0, difficulty: 0, members: false, points: 0, questsNeeded: [], statsNeeded: [], pointsNeeded: 0, sprite: -1, starts: [], params: {} };
  const many = <T>(read: () => T) => Array.from({ length: r.u8() }, read);
  /** texts have a byte 0 in front */
  const text = () => { r.skip(1); return r.cstring(); };
  for (let op; (op = r.u8()) !== 0;) {
    switch (op) {
      case 1: quest.name = text(); break;
      case 2: quest.sortName = text(); break;
      case 3: quest.progress.push(...many(() => ({ kind: "varp" as const, id: r.u16(), started: r.i32(), done: r.i32() }))); break;
      case 4: quest.progress.push(...many(() => ({ kind: "varbit" as const, id: r.u16(), started: r.i32(), done: r.i32() }))); break;
      case 5: r.skip(2); break;
      case 6: quest.type = r.u8(); break;
      case 7: quest.difficulty = r.u8(); break;
      case 8: quest.members = true; break;
      case 9: quest.points = r.u8(); break;
      case 10: quest.starts = many(() => r.i32()).map((at) => ({ x: (at >> 14) & 0x3fff, y: at & 0x3fff, plane: at >>> 28 })); break;
      case 12: r.skip(4); break; // a second place, of two quests; UNRESOLVED what for
      case 13: quest.questsNeeded = many(() => r.u16()); break;
      case 14: quest.statsNeeded = many(() => ({ skill: r.u8(), level: r.u8() })); break;
      case 15: quest.pointsNeeded = r.u16(); break;
      case 17: quest.sprite = r.spriteId(); break;
      case 18: case 19: many(() => { r.skip(12); r.cstring(); }); break; // other things needed: a variable, its least and greatest value, and what to call it
      case 22: quest.progress.push(...many(() => ({ kind: "varbit" as const, id: r.u24(), started: r.i32(), done: r.i32() }))); break;
      case 249: readParams(r, quest.params); break;
      default: throw new UnknownFormatError("quest", `unknown opcode ${op} at ${r.pos - 1}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("quest", `${r.remaining} trailing bytes`);
  return quest;
}
