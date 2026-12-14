// The films of pictures, as recorded for "Necromancy!" (R13 T919 to T1050): what is sent, and whom the server believes that one is over.
import test from "node:test";
import assert from "node:assert/strict";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { component } from "../src/components.ts";
import { cutscene } from "../src/content/cutscene.ts";
import { film, films } from "../src/content/film.ts";
import { island, of, options } from "./island.ts";

const DUMMY = 1, NECROMANCY = 2, WINDOW = 1197, MUTES = 7623, BY_FILM = 10953, PLAYING = 10954;
/** Ticks of film 1, which has ten seconds. */
const LENGTH = 17;

async function begin(id = DUMMY, o: { skip?: boolean } = {}) {
  const world = await island(films), me = await world.join("Ann"), log: string[] = [];
  me.news();
  const play = () => me.player.start(async () => { await film(me.player, id, o); log.push("over"); });
  return { ...world, ...me, log, play, ends: (id: number) => me.send({ type: "film_end", id }) };
}
const values = (packets: ServerPacket[], varp: number) => of(packets, "varps").flatMap((p) => p.values).filter((v) => v.id === varp).map((v) => v.value);
const scripts = (packets: ServerPacket[]) => of(packets, "script").map((p) => [p.id, ...p.args]);

test("a film opens, mutes and plays as recorded, and puts everything back in the tick after it ended", options, async () => {
  const { player, news, tick, log, play, ends, world } = await begin(NECROMANCY), begun = world.now;
  play(); await tick(0);
  const start = news();
  assert.deepEqual([values(start, MUTES), values(start, BY_FILM), values(start, PLAYING)], [[2, 6, 14], [2, 6, 14], [2]]);
  const [opened] = of(start, "if_open"), order = start.filter((p) => ["if_open", "script", "film_play"].includes(p.type)).map((p) => p.type);
  assert.deepEqual([opened.group, opened.parent, scripts(start), order], [WINDOW, component("1477:789"), [[14150, 7], [17562, 2, 0]], ["if_open", "script", "script", "film_play"]]);
  await tick(130);
  assert.deepEqual([log, player.locked], [[], "everything"]);
  await ends(NECROMANCY);
  const end = news();
  assert.deepEqual([log, world.now - begun, player.locked], [["over"], 131, false]);
  assert.deepEqual([values(end, MUTES), values(end, BY_FILM), values(end, PLAYING)], [[12, 8, 0], [12, 8, 0], [-1]]);
  assert.deepEqual([of(end, "if_close").map((p) => p.parent), scripts(end)], [[component("1477:789")], [[14150, 7], [17563]]]);
});

test("it goes on by itself five ticks after the end when the client never answers", options, async () => {
  const { log, play, tick, player } = await begin();
  play(); await tick(LENGTH + 4); assert.deepEqual(log, []);
  await tick(); assert.deepEqual([log, player.screen.isOpen(WINDOW)], [["over"], false]);
});

test("an end that comes too early, of another film, twice or without any film changes nothing", options, async () => {
  const { log, play, tick, ends, news, player } = await begin();
  for (const id of [DUMMY, NECROMANCY, 65535]) await ends(id);
  assert.deepEqual([news().filter((p) => p.type === "if_close" || p.type === "script"), player.filmEnded], [[], null]);
  play(); await tick(0);
  for (let t = 0; t < LENGTH - 3; t++) await ends(DUMMY);
  await ends(NECROMANCY); assert.deepEqual(log, []);
  await ends(DUMMY); assert.deepEqual(log, ["over"], "two ticks ahead of us is near enough");
  news();
  await ends(DUMMY); await ends(DUMMY);
  assert.deepEqual([log, scripts(news())], [["over"], []]);
  play(); await tick(0); await ends(DUMMY);
  assert.deepEqual(log, ["over"], "the next one is not over because the last one was");
});

test("with skipping allowed the button shows and the first end counts", options, async () => {
  const { log, play, tick, ends, news } = await begin(NECROMANCY, { skip: true });
  play(); await tick(0);
  assert.deepEqual(scripts(news()).at(-1), [17562, NECROMANCY, 1]);
  await tick(3); await ends(DUMMY); assert.deepEqual(log, []);
  await ends(NECROMANCY); assert.deepEqual(log, ["over"]);
});

test("walking and clicking do nothing meanwhile, and who leaves hears everything again", options, async () => {
  const { player, play, tick, send, world, session } = await begin(), { x, y } = player;
  player.vars.setBit(38839, 1); // the player's own: no effects
  play(); await tick(2);
  await send({ type: "walk", x: x + 1, y }); await tick(2);
  assert.deepEqual([player.x, player.y, player.screen.isOpen(WINDOW), player.vars.get(BY_FILM)], [x, y, true, 10]);
  world.leave(session); await tick(1);
  assert.deepEqual([player.vars.get(MUTES), player.vars.get(BY_FILM), player.vars.get(PLAYING)], [4, 0, -1]);
});

test("a cutscene around a film stays uninterrupted after it, and an unknown film fails before anything opens", options, async () => {
  const { player, tick, ends, news, log } = await begin();
  player.start(() => cutscene(player, async () => { await film(player, DUMMY); log.push(String(player.locked)); await player.delay(2); }));
  await tick(LENGTH + 2); await ends(DUMMY);
  assert.deepEqual(log, ["everything"]);
  await tick(10); news();
  player.start(async () => { await film(player, 99).catch((e) => log.push((e as Error).message)); }); await tick();
  assert.deepEqual([log[1], news().some((p) => p.type === "if_open")], ["there is no film 99", false]);
});
