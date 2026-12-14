import { ByteReader, UnknownFormatError } from "./bytes.ts";

/**
 * Render-animation set ("bas"): config index 2, group 32, file = bas id. Spec: docs/formats/appearance.md §2.
 * Sequence ids of 32767 mean "none" and are returned as -1.
 */
export interface BasType {
  stand: number; walk: number; run: number;
  walkBack: number; walkLeft: number; walkRight: number; runBack: number;
  turnA: number; turnB: number;                 // ops 38/39 (which is left is unknown)
  standVariants: { seq: number; weight: number }[];
  other: Record<number, unknown>;
}

const NONE = 32767;

export function decodeBasType(data: Uint8Array, build = 950): BasType {
  const r = new ByteReader(data);
  const t: BasType = { stand: -1, walk: -1, run: -1, walkBack: -1, walkLeft: -1, walkRight: -1, runBack: -1, turnA: -1, turnB: -1, standVariants: [], other: {} };
  const anim = () => { const v = r.varU32(); return v === NONE ? -1 : v; };
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: t.stand = anim(); t.walk = anim(); break;
      case 6: t.run = anim(); break;
      case 7: t.runBack = anim(); break;
      case 38: t.turnA = anim(); break;
      case 39: t.turnB = anim(); break;
      case 40: t.walkBack = anim(); break;
      case 41: t.walkLeft = anim(); break;
      case 42: t.walkRight = anim(); break;
      case 52: {
        const n = r.u8();
        for (let i = 0; i < n; i++) { const seq = anim(), weight = r.u8(); if (build >= 916) r.u8(); t.standVariants.push({ seq, weight }); }
        break;
      }
      case 2: case 3: case 4: case 5: case 8: case 9: case 27: case 43: case 44: case 45:
      case 46: case 47: case 48: case 49: case 50: case 51: t.other[op] = anim(); break;
      case 26: case 54: t.other[op] = [r.u8(), r.u8()]; break;
      case 53: t.other[op] = true; break;
      default: throw new UnknownFormatError("bas", `unknown opcode ${op} at ${r.pos - 1}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("bas", `${r.remaining} trailing bytes`);
  return t;
}

/** The stand animation: a weighted op-52 pick (rand in [0,1)), else op-1 idle (appearance.md §2.3). */
export function basStand(t: BasType, rand = 0): number {
  const v = t.standVariants.filter((s) => s.seq >= 0);
  if (v.length) {
    const sum = v.reduce((a, s) => a + s.weight, 0) || 1;
    let x = rand * sum;
    for (const s of v) { if ((x -= s.weight) < 0) return s.seq; }
    return v[v.length - 1].seq;
  }
  return t.stand;
}
/** How one walks; who has no walk stands (appearance.md §2.3). */
export function basWalk(t: BasType) { return t.walk >= 0 ? t.walk : basStand(t); }
