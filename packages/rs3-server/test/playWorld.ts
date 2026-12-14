// Plays the whole game with nothing but packets, for tests of quests and NPCs (docs/CONTENT.md, "Test it").
import assert from "node:assert/strict";
import path from "node:path";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { WalkRegions } from "../../rs3-collision/src/walkRegions.ts";
import { EXAMINE, NO_CHILD, type GamePacket, type ServerPacket } from "../../rs3-protocol/src/index.ts";
import type { Tile } from "../src/actor.ts";
import { component, type ComponentName } from "../src/components.ts";
import type { Content } from "../src/content.ts";
import { allContent } from "../src/content/index.ts";
import { gameData } from "../src/gameData.ts";
import { optionsOf } from "../src/ground.ts";
import { monstersFrom } from "../src/npcStats.ts";
import type { SavedPlayer } from "../src/player.ts";
import { readSpawns } from "../src/spawns.ts";
import { World, type Session } from "../src/world.ts";
import { arrives, of, opcodes } from "./island.ts";

const root = path.resolve(import.meta.dirname, "../../..");
/** What goes on in a dialogue, by its interface, and the answers of a choice. */
export const NEXT: Record<number, ComponentName> = { 1184: "1184:15", 1191: "1191:15", 1189: "1189:20", 1186: "1186:8" }, CHOICE = 1188;
/** The text of each box, and how many lines there is room for where somebody speaks. */
const WORDS = (["1184:10", "1191:10", "1186:3", "1189:3"] as const).map(component), SPOKEN = WORDS.slice(0, 2), ROOM = 4;
/** Numbers of the options of an item in the backpack, in their order; and the most ticks that a way may take. */
const ITEM_OPTIONS = [1, 2, 3, 7, 8], FAR = 300;
export const CHOICES = ["1188:8", "1188:13", "1188:18", "1188:23", "1188:28"] as const;

/**
 * The whole game, all content on its own map, for tests that play a quest: every click is a packet. New players stand at
 * `start`; `load` are the other places they get to, because the map comes in pieces.
 */
export async function playWorld({ start, load = [], write = () => {}, random }: { start: Tile; load?: readonly Tile[]; /** more content, for a test */ write?(game: Content): void; /** what chances are decided with, and where NPCs walk */ random?(): number }) {
  const ground = new WalkRegions(new GroupStore(path.join(root, ".local/cache"))), saved = new Map<string, string>();
  for (const { x, y } of [start, ...load]) await ground.loadAround(x, y);
  const saves = { load: (account: string) => { const text = saved.get(account); return text ? JSON.parse(text) as SavedPlayer : null; }, save: (p: SavedPlayer) => { saved.set(p.account, JSON.stringify(p)); }, names: () => [] };
  const content = allContent({ skipCreation: true });
  write(content);
  const world = new World(ground, { data: gameData(path.join(root, ".local/cache"), opcodes), content, npcs: readSpawns(path.join(root, "data/rs3")), monsters: monstersFrom(path.join(root, "data/rs3/wiki/npc-life-points.json")), start, saves, random });
  const tick = async (ticks = 1) => { for (let i = 0; i < ticks; i++) { await new Promise((r) => setImmediate(r)); world.tick(); await new Promise((r) => setImmediate(r)); } };
  const enter = async (name: string) => {
    const got: ServerPacket[] = [], words: string[] = [], tooLong: string[] = [], session: Session = { send: (p) => { got.push(p); arrives(world, session, p); if (p.type === "if_text" && WORDS.includes(p.component)) hear(p); }, replaced() {}, refuse() {}, loggedOut() {} };
    world.enter(name, session); await tick(2);
    const player = world.online.find((p) => p.name === name)!, { screen, backpack } = player;
    const send = async (packet: GamePacket, ticks = 1) => { world.receive(session, packet); await tick(ticks); };
    const hear = ({ component: on, text }: { component: number; text: string }) => {
      words.push(text.replace(/<br>/g, " ").replace(/<[^>]*>/g, ""));
      if (SPOKEN.includes(on) && text.split("<br>").length > ROOM) tooLong.push(text);
    };
    const allFits = () => assert.deepEqual(tooLong, [], `pages have ${ROOM} lines`);
    /** Clicks and waits until they got there, however far it is and wherever the other one walks, and has begun with it. */
    const walkAndDo = async (packet: GamePacket) => { await send(packet); for (let i = 0; i < FAR && player.using; i++) await tick(); assert.ok(!player.using, "got there"); await tick(2); };
    const slotOf = (item: number) => backpack.slots.findIndex((s) => s?.id === item);
    const npcOf = (type: number) => { const npc = world.npcs.nearest(type, player); assert.ok(npc, `NPC ${type}`); return npc; };
    const locAt = (id: number, at: Tile) => { const loc = ground.map.near(at.x, at.y, at.plane, 12).find((l) => l.id === id); assert.ok(loc, `loc ${id}`); return loc; };
    const seenAs = (id: number) => { const { morph } = ground.config(id)!; return ground.config(morph ? player.vars.shown(morph) : id); };
    const held = (item: number) => ({ component: component("1473:5"), child: slotOf(item), item });
    /** Clicks on a button, or on child `child` of a list. */
    const click = (on: ComponentName, child = NO_CHILD, option = 1) => send({ type: "if_button", component: component(on), child, item: -1, option });
    /** Clicks through a dialogue and picks these answers as they are asked; a component, such as "1500:410", for the offer of a quest. Gives the answers there were, for each choice. */
    const talk = async (...picked: string[]) => {
      const said: string[] = [];
      for (let i = 0; i < 60; i++) {
        const last = of(got.splice(0), "script").filter((p) => p.id === 5589).at(-1), box = [...Object.keys(NEXT).map(Number), CHOICE].find((group) => screen.isOpen(group));
        if (screen.isOpen(1500) && !screen.isOpen(CHOICE)) { if (!picked.length) return said; const on = picked.shift()!; await click(on as ComponentName); continue; }
        if (box === undefined) { assert.deepEqual(picked, [], "all was asked"); allFits(); return said; }
        if (box !== CHOICE) { await send({ type: "resume", component: component(NEXT[box]), child: NO_CHILD }); continue; }
        if (!last) { await tick(); continue; }
        const asked = last.args.slice(2).map(String), answer = picked.shift();
        said.push(asked.filter(Boolean).join("|"));
        if (answer === undefined) return said;
        assert.ok(asked.includes(answer), `${answer} in ${asked.join()}`);
        await send({ type: "resume", component: component(CHOICES[asked.indexOf(answer)]), child: NO_CHILD });
      }
      throw new Error("the dialogue does not end");
    };
    const go = async (at: Tile) => { world.teleport(player, at); await tick(2); got.length = 0; };
    return {
      player, session, send, talk, go, click, held, count: (item: number) => backpack.count(item), news: () => got.splice(0),
      /** what was said and written in dialogues since the last call */
      heard: () => { allFits(); return words.splice(0).join("\n"); },
      /** picks an option of the nearest of these NPCs, the first one without a name */
      npc: (type: number, option?: string) => { const npc = npcOf(type), { options } = world.shownNpc(player, npc)!.config, index = option ? options.indexOf(option) : 0; assert.ok(index >= 0, `${type} has ${options.join()}`); return walkAndDo({ type: "use_npc", index: npc.who.index, option: index }); },
      onNpc: (item: number, type: number) => walkAndDo({ type: "use_on_npc", ...held(item), index: npcOf(type).who.index }),
      examineNpc: (type: number) => send({ type: "use_npc", index: npcOf(type).who.index, option: EXAMINE }),
      item: (item: number, option: string) => { const { inventoryActions } = world.data.item(item)!, index = inventoryActions.indexOf(option); assert.ok(index >= 0, `${item} has ${inventoryActions.join()}`); return send({ type: "if_button", ...held(item), option: ITEM_OPTIONS[index] }, 3); },
      loc: (id: number, option: string, at: Tile = player, ticks = 12) => { const l = locAt(id, at), index = optionsOf(seenAs(id)).indexOf(option); assert.ok(index >= 0, `${id} has ${optionsOf(seenAs(id)).join()}`); return send({ type: "use_loc", id, x: l.x, y: l.y, level: l.level, shape: l.type, option: index }, ticks); },
      onLoc: (item: number, id: number, ticks = 12) => { const l = locAt(id, player); return send({ type: "use_on_loc", ...held(item), on: { id, x: l.x, y: l.y, level: l.level, shape: l.type } }, ticks); },
      take: (item: number, at: Tile) => send({ type: "use_ground_item", id: item, x: at.x, y: at.y, plane: at.plane, option: world.data.item(item)!.groundActions.indexOf("Take") }, 12),
    };
  };
  return { world, tick, enter, leave: async (session: Session) => { world.leave(session); await tick(); } };
}
export type Me = Awaited<ReturnType<Awaited<ReturnType<typeof playWorld>>["enter"]>>;
