// Players who send anything at any moment, for tests: every packet is one the protocol knows, with sensible or wild values.
import { NO_CHILD, type GamePacket } from "../../rs3-protocol/src/index.ts";
import { component, type ComponentName } from "../src/components.ts";
import type { Player } from "../src/player.ts";
import type { World } from "../src/world.ts";

/** Numbers from 0 to 1 that are the same for the same seed. */
export function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Buttons without a handler, that a script waits for: yes to buying and to selling. */
const SCRIPTS_WAIT_FOR: ComponentName[] = ["1265:170", "1265:195"];
const BACKPACK = component("1473:5"), WILD = [0, 1, 2, 0x7fff, 0xfffe, 0xffff];

/** Makes packets of a player; one in ten values is wild. `options` limits what is done with items. */
export function hostile(world: World, random: () => number, itemOptions: readonly number[] = [1, 2, 3, 7, 8, 10]) {
  const upTo = (n: number) => Math.floor(random() * n);
  const one = <T>(from: readonly T[]) => from[upTo(from.length)];
  const u16 = (sensible: number) => (random() < 0.1 ? one(WILD) : sensible & 0xffff);
  const i32 = (sensible: number) => (random() < 0.1 ? one([0, -1, 1, 0x7fffffff, -0x80000000]) : sensible);
  const option = () => (random() < 0.1 ? one([0, 5, 255]) : one([0, 1, 2, 3]));
  const { content, ground } = world, buttons = [...content["buttons"].keys(), ...content["drags"].keys(), ...SCRIPTS_WAIT_FOR];

  return (p: Player): GamePacket => {
    const tile = () => ({ x: u16(p.x + upTo(21) - 10), y: u16(p.y + upTo(21) - 10) });
    const held = () => { const slot = upTo(p.backpack.slots.length); return { component: random() < 0.9 ? BACKPACK : component(one(buttons)), child: u16(slot), item: i32(p.backpack.slots[slot]?.id ?? -1) }; };
    const button = () => {
      const open = buttons.filter((b) => p.screen.isOpen(Number(b.split(":")[0]))), on = one(random() < 0.95 && open.length ? open : buttons), child = random() < 0.2 ? NO_CHILD : u16(upTo(30));
      const [from] = [p.backpack, p.bank, p.worn, p.offer].map((c) => c.slots[child]).filter(Boolean);
      return { component: component(on), child, item: i32(from?.id ?? -1) };
    };
    const loc = () => { const l = one(ground.map.near(p.x, p.y, p.plane, 12)) ?? { id: 0, x: 0, y: 0, level: 0, type: 0 }; return { id: l.id, x: u16(l.x), y: u16(l.y), level: l.level, shape: l.type }; };
    const npc = () => u16(one(world.npcs.all.filter((n) => p.near(n, 20)))?.who.index ?? 0), player = () => u16(one(world.online).index);
    const item = () => { const i = one(world.groundItems.all) ?? { id: 0, x: 0, y: 0, plane: 0 }; return { id: i.id, x: u16(i.x), y: u16(i.y), plane: i.plane }; };
    const kinds: (() => GamePacket)[] = [
      () => ({ type: "walk", ...tile() }),
      () => ({ type: "if_button", ...button(), option: 1 + upTo(10) }),
      () => ({ type: "if_button", ...held(), option: random() < 0.1 ? upTo(256) : one(itemOptions) }),
      () => ({ type: "drag", ...held(), on: held() }),
      () => ({ type: "drag", ...button(), on: button() }),
      () => ({ type: "use_loc", ...loc(), option: option() }),
      () => ({ type: "use_npc", index: npc(), option: option() }),
      () => ({ type: "use_player", index: player(), option: upTo(8) }),
      () => ({ type: "use_ground_item", ...item(), option: one([2, 2, 5, 255]) }),
      () => ({ type: "use_on_interface", ...held(), on: held() }),
      () => ({ type: "use_on_loc", ...held(), on: loc() }),
      () => ({ type: "use_on_npc", ...held(), index: npc() }),
      () => ({ type: "use_on_player", ...held(), index: player() }),
      () => ({ type: "resume", component: component(one(["1184:15", "1191:15", "1189:20", "1186:8", "1188:8", "1188:13", "1188:18", "1370:31"])), child: NO_CHILD }),
      () => ({ type: "resume_number", value: i32(upTo(40)) }),
      () => ({ type: "resume_abort" }),
      () => ({ type: "resume_text", text: one(["", "a", "<col=ff0000>", "x".repeat(4000), "\u0000‮"]) }),
      () => ({ type: "chat", text: one(["", "hello", "<img=1>", "y".repeat(4000), "\u0007‮"]) }),
      () => ({ type: "close_modal", groups: Array.from({ length: upTo(4) }, () => one([1184, 1186, 1188, 1244, 1265, 1370, 517, 334, 335, 336, 449, upTo(0x10000)])) }),
      () => ({ type: "ready" }),
      () => ({ type: "keep_varcs", values: Array.from({ length: upTo(20) }, () => ({ id: upTo(0x10000), value: i32(upTo(100)) })) }),
    ];
    return one(kinds)();
  };
}
