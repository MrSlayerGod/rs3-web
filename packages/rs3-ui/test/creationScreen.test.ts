import { test } from "../../../cache-service/test/whole.ts";
import "../../rs3-server/test/noMistakes.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { splitArchive } from "../../rs3-formats/src/archive.ts";
import { opcodeTableFromEntries } from "../../rs3-formats/src/cs2.ts";
import { WalkMap } from "../../rs3-collision/src/walkMap.ts";
import { WearSlot } from "../../rs3-formats/src/playerLook.ts";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { allContent } from "../../rs3-server/src/content/index.ts";
import { gameData } from "../../rs3-server/src/gameData.ts";
import { World } from "../../rs3-server/src/world.ts";
import { ChatHistory } from "../src/hud/chat.ts";
import { Hud, type Placed } from "../src/hud/hud.ts";
import { Minimenu } from "../src/hud/minimenu.ts";
import { ClientOptions } from "../src/hud/options.ts";
import { CLIENT } from "../src/hud/vars.ts";

// The game's own creation screen and our server, talking to each other. Needs the local cache mirror.
const local = path.resolve(import.meta.dirname, "../../../.local"), table = path.resolve(import.meta.dirname, "../../../data/rs3/cs2-opcodes-952.json"), cacheDir = path.join(local, "cache");
const skip = !new GroupStore(cacheDir).has(3, 1420);

const SCREEN = 1420, MODES = 798, NAMES = 786, EXPERIENCE = 1775;
const GAME_MODE = 49039, HARDCORE = 2;
const id = (group: number, component: number) => (group << 16) | component;
const KITS = id(SCREEN, 98), COLOURS = id(SCREEN, 126), OPEN_COLOURS = id(SCREEN, 118), TYPED_NAME = 2563;

test("a character is made on the game's own screen", { skip, timeout: 120_000 }, async () => {
  const store = new GroupStore(cacheDir, { offline: true }), anywhere = { ready: () => true, loadAround() {}, regionAt: () => undefined, map: new WalkMap() };
  const world = new World(anywhere as never, { data: gameData(cacheDir), content: allContent() });
  const before: ServerPacket[] = [], errors: string[] = [];
  let clock = 0, hud: Hud | undefined;
  const session = { send: (p: ServerPacket) => { if (hud) hud.receive(p); else before.push(p); }, replaced() {}, refuse() {}, loggedOut() {} };
  world.enter("ann", session);
  world.tick();
  const source = {
    cacheId: PINNED_CACHE.id,
    groupFiles: async (major: number, group: number) => splitArchive(decompressContainer((await store.getGroup(major, group))!), (await store.refTable(major)).groups.get(group)!.childIds),
    hasGroup: async (major: number, group: number) => (await store.refTable(major)).groups.has(group),
  };
  const made = new Hud(source, opcodeTableFromEntries(JSON.parse(fs.readFileSync(table, "utf8")).opcodes), { width: 1280, height: 834 }, {
    clock: () => clock, held: () => ({ shift: false, ctrl: false, alt: false }), playerName: () => "ann", combatLevel: () => 3, tile: () => 0, usePlayer() {}, target: () => null,
    send: (p) => world.receive(session, p), chat: new ChatHistory(), menu: new Minimenu(), options: new ClientOptions(), appearance: { look: null },
  });
  made.onError = (message) => errors.push(message);
  await made.prepare();
  for (const p of before) if (p.type !== "if_open" || [SCREEN, MODES, NAMES].includes(p.group)) made.receive(p); // not the game's panels behind it
  hud = made;

  const pass = async (cycles = 60) => { for (let i = 1; i <= cycles; i++) { clock++; made.cycle(); await made.settled(); if (i % 30 === 0) world.tick(); } await made.settled(); };
  const all = (among: Placed[] = made.layout().placed): Placed[] => among.flatMap((n) => [n, ...all(n.children)]);
  const shown = (group: number) => all().some((n) => n.uid >>> 16 === group);
  const press = async (uid: number) => { assert.ok(made.layout().shown.has(uid), `${uid >>> 16}:${uid & 65535} is there`); made.pointer.choose(uid, 1); await pass(); };
  const pressIn = async (list: number, index: number) => press(all().find((n) => { const o = made.components.origin(n.uid); return o?.parent === list && o.index === index; })!.uid);
  const player = world.online[0];
  await pass();

  for (const [tab, slot, colour] of [[87, WearSlot.Hair, 0], [71, WearSlot.Beard, 0], [83, WearSlot.Body, 1], [79, WearSlot.Legs, 2], [75, WearSlot.Feet, 3]] as const) {
    const kit = player.look.kits[slot], shade = player.look.colours[colour];
    await press(id(SCREEN, tab));
    await pressIn(KITS, 1);
    assert.notEqual(player.look.kits[slot], kit);
    await press(OPEN_COLOURS);
    await pressIn(COLOURS, tab === 71 ? 6 : 4);
    assert.notEqual(player.look.colours[colour], shade);
    await press(OPEN_COLOURS);
  }

  await press(id(SCREEN, 58));
  assert.ok(shown(MODES));
  await press(id(MODES, 22));
  await press(id(MODES, 6));
  assert.ok(shown(MODES), "an ironman chooses a difficulty too");
  await press(id(MODES, 33));
  await press(id(MODES, 6));
  assert.ok(!shown(MODES));
  assert.equal(player.vars.bit(GAME_MODE), HARDCORE);

  await press(id(SCREEN, 50));
  assert.ok(shown(NAMES), "Play asks for a name first");
  const { x, y, width, height } = made.layout().shown.get(id(NAMES, 21))!.box, [suggestion, ...rest] = made.pointer.options(x + width / 2, y + height / 2);
  assert.ok(!rest.some(({ verb }) => verb === suggestion.verb), "the button and its layer are one");
  suggestion.act();
  await pass();
  const name = made.vars.getString(CLIENT, TYPED_NAME);
  assert.match(name, /^\w+$/);
  await press(id(NAMES, 6));
  await press(id(SCREEN, 50));
  await pass(); // the server asks for the name once more
  assert.ok(shown(EXPERIENCE));
  await press(id(EXPERIENCE, 73));
  assert.ok(!shown(SCREEN));
  assert.equal(player.name, name);
  assert.equal(player.locked, false);
  assert.deepEqual(errors, []);
});
