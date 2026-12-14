import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { IfEvent } from "../../rs3-protocol/src/index.ts";
import { component } from "../src/components.ts";
import { bigWindows } from "../src/content/bigWindows.ts";
import { settings } from "../src/content/settings.ts";
import { windows } from "../src/content/windows.ts";
import { worldMap } from "../src/content/worldMap.ts";
import type { SavedPlayer } from "../src/player.ts";
import { savesIn } from "../src/saves.ts";
import { island, of, options } from "./island.ts";

const CLASSIC = 27169, TOOLTIPS = 42094, SHAPE = 60446, LOCKED = 19925, WINDOW = 18994;
/** Where the settings of the page about windows begin, and of the one about the mouse. */
const LAYOUT_PAGE = 4096 + 17 * 256, MOUSE_PAGE = 4096 + 12 * 256;

test("every window can be moved by its border and closed, and the player's own layout is asked for unless it is fixed", options, async () => {
  const { join } = await island((game) => { game.onEnter(({ name, vars }) => vars.setBit(CLASSIC, Number(name === "Bob"))); windows(game); });
  const ann = (await join("Ann")).news(), bob = (await join("Bob")).news(), border = of(ann, "if_events").filter((e) => e.component === component("1477:108"));
  assert.deepEqual(border.map((e) => [e.from, e.to]), [[0, 7], [11, 13]]);
  assert.ok(border.every((e) => e.events & IfEvent.DragRoot));
  assert.deepEqual([ann, bob].map((news) => of(news, "script").filter((s) => s.id === 20347).length), [1, 0]);
});

test("the settings window opens at the tab it was left at, and its checkboxes and lists change what they are about", options, async () => {
  const { join } = await island((game) => { bigWindows(game); settings(game); }), ann = await join("Ann"), { vars } = ann.player;
  await ann.click("1433:15");
  assert.equal(vars.bit(WINDOW), 9);
  await ann.click("1477:749", { child: 8 });
  await ann.click("1433:15");
  assert.equal(vars.bit(19001), 3);

  await ann.click("1477:749", { child: 0 });
  const tooltips = vars.bit(TOOLTIPS);
  await ann.click("365:19", { child: MOUSE_PAGE + 1 });
  assert.equal(vars.bit(TOOLTIPS), 1 - tooltips);
  for (const [entry, shape] of [[1, 1], [9, 1], [0, 0]]) {
    await ann.click("365:19", { child: LAYOUT_PAGE + 4, item: entry });
    assert.deepEqual([vars.bit(SHAPE), ann.player.screen.isOpen(1319)], [shape, shape === 1], `entry ${entry}`);
  }
  const locked = vars.bit(LOCKED);
  await ann.click("1477:67", { child: 1 });
  assert.equal(vars.bit(LOCKED), 1 - locked);
});

test("the server keeps the client variables that are its to keep, and gives them back", options, async () => {
  const saved = new Map<string, SavedPlayer>(), saves = { load: (a: string) => saved.get(a) ?? null, save: (p: SavedPlayer) => { saved.set(p.account, p); }, names: () => [] };
  const { join, world } = await island(() => {}, { saves }), ann = await join("Ann");
  await ann.send({ type: "keep_varcs", values: [{ id: 2923, value: 7 }, { id: 4108, value: 8 }] }); // the backpack's place; the layout in use
  world.leave(ann.session);
  const back = await join("Ann");
  assert.deepEqual(of(back.news(), "varcs").flatMap((p) => p.numbers).filter((v) => v.id === 2923 || v.id === 4108), [{ id: 2923, value: 7 }]);
});

test("a save of the first version keeps its settings and experience", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "rs3saves-"));
  const player = { account: "ann", name: "Ann", varps: { 5839: 8256, 41: 3 } }, xp = { mining: 17.25 };
  await fs.writeFile(path.join(dir, "player-ann.json"), JSON.stringify({ version: 1, player: { ...player, xp } }));
  assert.deepEqual(savesIn(dir).load("ann"), { ...player, varcs: {}, skills: { xp: { mining: 172 }, shifts: {} }, effects: [] });
  await fs.rm(dir, { recursive: true });
});

test("a save that can't be read keeps only its own name taken", async (t) => {
  t.mock.method(console, "error", () => {});
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "rs3saves-"));
  await fs.writeFile(path.join(dir, "player-old%20bob.json"), "{ half");
  await fs.writeFile(path.join(dir, "player-ann.json"), JSON.stringify({ version: 2, player: { account: "Ann", name: "Ember" } }));
  assert.deepEqual(savesIn(dir).names().map(({ account, name }) => [account, name]), [["Ann", "Ember"], ["old bob", ""]]);
  await fs.rm(dir, { recursive: true });
});

test("edit mode ends the dialogue that was open", options, async () => {
  const { join, tick } = await island(settings), me = await join("Ann"), { player } = me;
  player.start(() => player.say("one"));
  await tick();
  assert.equal(player.screen.isOpen(1191), true);
  await me.click("1433:22");
  assert.deepEqual([player.screen.isOpen(1191), player.screen.isOpen(1475), player.scripts.running], [false, true, false]);
});

test("the World Map opens on the player and restores the game view when closed", options, async () => {
  const { join } = await island(worldMap), me = await join("Ann"), { screen, x, y, plane } = me.player;
  const tile = (plane << 28) | (x << 14) | y;
  me.news();
  await me.click("1465:11", { option: 2 });
  assert.equal(screen.isOpen(1422), false);

  for (const close of [() => me.click("1422:112"), () => me.send({ type: "close_modal", groups: [1422] })]) {
    await me.click("1465:11");
    const opening = me.news();
    assert.deepEqual(of(opening, "varcs").flatMap(({ numbers }) => numbers), [{ id: 674, value: tile }, { id: 622, value: tile }]);
    assert.deepEqual(of(opening, "if_open").map(({ parent, group, modal }) => [parent, group, modal]), [
      [component("1477:32"), 1421, false], [component("1477:846"), 1422, true], [component("1422:77"), 1612, false],
    ]);
    assert.equal(screen.isOpen(1482), false);
    await close();
    assert.equal(screen.isOpen(1421) || screen.isOpen(1422), false);
    assert.equal(screen.isOpen(1482), true);
    const closing = me.news();
    assert.equal(of(closing, "script").filter(({ id }) => id === 8105).length, 1);
    assert.deepEqual(of(closing, "if_close").map(({ parent }) => parent), (["1477:846", "1422:77", "1477:32"] as const).map(component), "the window inside it too: the client keeps what the server hung");
  }
});
