// Making a character, as the recording of the live game has it (skipped without the local mirror).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { WalkRegions } from "../../rs3-collision/src/walkRegions.ts";
import { WearSlot } from "../../rs3-formats/src/playerLook.ts";
import { NO_CHILD, type ServerPacket } from "../../rs3-protocol/src/index.ts";
import { component, type ComponentName } from "../src/components.ts";
import { Content } from "../src/content.ts";
import { creation } from "../src/content/creation.ts";
import { gameData } from "../src/gameData.ts";
import type { Player, SavedPlayer } from "../src/player.ts";
import { World } from "../src/world.ts";
import { walk } from "./packets.ts";

const root = path.resolve(import.meta.dirname, "../../../.local/cache");
const options = { skip: !fs.existsSync(path.join(root, String(PINNED_CACHE.id), "255/255.dat")) && "no local mirror" };
const FULL_SCREEN = component("1477:861");

async function game() {
  const ground = new WalkRegions(new GroupStore(root)), content = new Content(), begun: Player[] = [];
  await ground.loadAround(3797, 4254);
  creation(content);
  content.onCharacterMade((player) => begun.push(player));
  const saved = new Map<string, SavedPlayer>();
  const saves = { load: (account: string) => saved.get(account) ?? null, save: (p: SavedPlayer) => { saved.set(p.account, structuredClone(p)); }, names: () => [...saved.values()] };
  const world = new World(ground, { data: gameData(root), content, saves });
  const tick = async () => { world.tick(); await new Promise((r) => setImmediate(r)); };
  const enter = async (name: string) => {
    const got: ServerPacket[] = [], session = { send: (p: ServerPacket) => { got.push(p); }, replaced() {}, refuse() {}, loggedOut() {} };
    world.enter(name, session);
    await tick();
    const player = world.online.at(-1)!;
    const click = async (on: ComponentName, child = NO_CHILD) => { world.receive(session, { type: "if_button", component: component(on), child, item: -1, option: 1 }); await tick(); };
    const type = async (text: string) => { world.receive(session, { type: "resume_text", text }); await tick(); };
    const aboutName = () => got.filter((p) => p.type === "script" && p.id === 1246).at(-1) as Extract<ServerPacket, { type: "script" }> | undefined;
    return { got, session, player, click, type, aboutName };
  };
  return { world, begun, tick, enter };
}

test("a new player starts in the screen, and every choice changes the look", options, async () => {
  const { enter } = await game(), { got, player, click } = await enter("ann");
  assert.ok(got.some((p) => p.type === "if_open" && p.parent === FULL_SCREEN && p.group === 1420));
  assert.deepEqual(player.look.kits.filter((k) => k >= 0), [18, 26, 36, 0, 34, 42, 10]);
  assert.deepEqual(player.look.colours, [0, 0, 0, 199, 0]);
  // button by button what the live game answered
  await click("1420:87"); await click("1420:98", 19);
  assert.equal(player.look.kits[WearSlot.Hair], 97);
  await click("1420:83"); await click("1420:98", 11); await click("1420:126", 2);
  await click("1420:79"); await click("1420:126", 2); await click("1420:98", 5);
  await click("1420:75"); await click("1420:98", 1); await click("1420:126", 0);
  await click("1420:71"); await click("1420:126", 10); await click("1420:98", 11);
  assert.deepEqual(player.look.kits.filter((k) => k >= 0), [116, 26, 88, 97, 34, 43, 11]);
  assert.deepEqual(player.look.colours, [5, 101, 101, 9, 0]);
  await click("1420:105");
  assert.equal(player.look.female, true);
  assert.equal(player.look.kits[WearSlot.Beard], -1);
  const before = player.look;
  await click("1420:98", 400); await click("1420:126", 3);
  assert.deepEqual(player.look, before, "there is nothing there to choose");
});

test("game mode", options, async () => {
  const { enter } = await game(), { player, click } = await enter("ann");
  const seen: number[] = [];
  for (const button of ["798:22", "798:32", "798:12"] as const) { await click(button); seen.push(player.vars.get(4819)); }
  assert.deepEqual(seen, [1568, 1632, 1536]);
  await click("798:6", 0);
  assert.equal(player.vars.get(4819), 0);
});

test("a name is needed, must be good and free, and then the game begins", options, async () => {
  const { world, enter, begun, tick } = await game();
  await enter("Zed");
  const { got, session, player, click, type, aboutName } = await enter("ann");
  const answer = async (name: string) => { await click("786:0"); await type(name); await tick(); return aboutName()!.args[1]; };
  await click("1420:50");
  assert.equal(aboutName()!.args[1], 0, "no name yet");
  assert.equal(await answer("no!"), 0);
  assert.equal(await answer("zed"), 0, "taken");
  assert.equal(await answer("Ember fox"), 1);
  world.receive(session, walk(3799, 4254)); await tick(); await tick();
  assert.equal(player.route.length, 0, "the player stays where they are");
  await click("1420:50"); await type("Ember fox"); await tick();
  assert.ok(got.some((p) => p.type === "if_open" && p.group === 1775));
  assert.deepEqual(begun, []);
  await click("1775:73"); await tick();
  assert.deepEqual(begun, [player]);
  assert.ok(got.some((p) => p.type === "if_close" && p.parent === FULL_SCREEN));
  assert.equal(player.name, "Ember fox");

  world.leave(session); await tick();
  const again = await enter("ann");
  assert.equal(again.player.name, "Ember fox");
  assert.ok(!again.got.some((p) => p.type === "if_open" && p.group === 1420), "not asked again");
});

test("Done pressed while the name is being checked counts when that is over, but not for a bad name", options, async () => {
  const { enter, tick } = await game(), { got, player, click, type, aboutName } = await enter("ann"), asked = () => got.some((p) => p.type === "if_open" && p.group === 1775);
  await click("786:0"); await click("1420:50"); await type("no!"); await tick();
  assert.deepEqual([aboutName()!.args[1], asked()], [0, false]);
  await click("1420:50"); await tick(); await tick(); await tick(); await tick();
  await click("786:0"); await type("Ember fox"); await tick();
  assert.deepEqual([aboutName()!.args[1], asked()], [1, false], "Done was pressed long before this name");
  await click("786:0"); await click("1420:50"); await click("1420:50"); await type("Ember fox"); await tick();
  assert.ok(asked());
  await click("1775:73"); await tick();
  assert.equal(player.name, "Ember fox");
});

test("Done right after typing a name, before the screen had it checked", options, async () => {
  const { enter, tick } = await game(), { got, click, type, aboutName } = await enter("ann");
  await click("1420:50");
  await click("786:0"); await type("Ember hart"); await tick();
  assert.equal(aboutName()!.args[1], 1);
  assert.ok(!got.some((p) => p.type === "if_open" && p.group === 1775), "the first Done only shows the field: a suggestion picked right after it can still be changed");
  await click("786:0"); await type("no!"); await tick();
  await click("1420:50");
  assert.equal(aboutName()!.args[3], "", "not the name that is typed, so the screen asks for a check");
  await click("786:0"); await type("Ember fox"); await tick();
  assert.ok(got.some((p) => p.type === "if_open" && p.group === 1775));
});

test("who leaves halfway starts over", options, async () => {
  const { world, enter, tick } = await game(), { session } = await enter("ann");
  world.leave(session); await tick();
  assert.ok((await enter("ann")).got.some((p) => p.type === "if_open" && p.group === 1420));
});

test("what the screen behind the last question still asks for, as when a key is typed, leaves its answers working", options, async () => {
  const { enter, tick, begun } = await game(), { got, player, click, type } = await enter("ann");
  await click("1420:105");
  const { look } = player;
  await click("786:0"); await click("1420:50"); await type("Ember fox"); await tick();
  assert.ok(got.some((p) => p.type === "if_open" && p.group === 1775));
  await click("786:0"); await type("Ember foxx"); await click("1420:50"); await click("786:7"); await click("1420:111"); await tick();
  await click("1775:64"); await tick();
  assert.deepEqual([begun, player.name, player.look], [[player], "Ember fox", look]);
});
