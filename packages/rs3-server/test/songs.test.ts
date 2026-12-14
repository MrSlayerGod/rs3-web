// The music of places and of scripts, as recorded (skipped without the local mirror).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Tile } from "../src/actor.ts";
import type { Player } from "../src/player.ts";
import { of, options } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const GRAVES: Tile = { x: 3244, y: 3197, plane: 0 }, LUMBRIDGE = { x: 3241, y: 3203, plane: 0 }, VARROCK = { x: 3213, y: 3395, plane: 0 }, EAST = { x: 3265, y: 3428, plane: 0 };
const SILENCE = 2167, YESTERYEAR = 37355, HOME = { 17: 37990, 35: 35960, 60: 35099, 58: 36067 }, FILM = 207;

async function begin(start: Tile, random?: () => number) {
  const game = await playWorld({ start, load: [LUMBRIDGE], random }), me = await game.enter("Ann"), { player } = me, { world } = game;
  /** The songs, and what was said of them, since the last call. */
  const news = () => { const got = me.news(); return { songs: of(got, "music").filter((m) => !m.jingle).map((m) => [m.id, m.volume]), told: of(got, "message").filter((m) => /music list/.test(m.text)).map((m) => m.text.replace(/.*: (.*)\./, "$1")) }; };
  const go = async (to: Tile) => { world.teleport(player, to); await game.tick(2); return news(); };
  const over = async (id: number) => { await me.send({ type: "song_end", id }); return news().songs; };
  return { ...game, me, player, news, go, over };
}
const known = (player: Player, varp: number, bit: number) => (player.vars.get(varp) >>> bit) & 1;

test("the cache gives the piece of music and the volume of every song that was recorded", options, async () => {
  const { world: { data } } = await begin(GRAVES), [names, tracks, volumes] = [1345, 1351, 9923].map((id) => data.list(id)!);
  for (const [song, track, volume, name] of [
    [161, 37355, 150, "Yesteryear"], [17, 37990, 140, "Autumn Voyage"], [1180, 34086, 135, "The Town"], [82, 39020, 150, "Medieval"], [1170, 38383, 150, "Garden Echo"], [29, 37884, 180, "Crystal Sword"],
    [1569, 80923, 190, "Fortitude"], [1287, 17480, 115, "Icthlarin's Little Helper"], [36, 32130, 170, "Dunjun"], [89, 33928, 140, "Newbie Melody"], [58, 36067, 130, "Harmony"], [40, 32998, 150, "Expanse"], [1229, 6656, 150, "Death"], [743, 2329, 150, "The Pact"],
  ] as const) assert.deepEqual([tracks.get(song), volumes.get(song) ?? 150, names.get(song)], [track, volume, name]);
});

test("a song begins with the game, and another one a tick after the first step into the next place", options, async () => {
  const { me, player, tick, world, news } = await begin(GRAVES);
  assert.deepEqual(news(), { songs: [[YESTERYEAR, 150]], told: [] });
  await me.send({ type: "walk", ...LUMBRIDGE } as never, 0);
  let crossed = 0, came = 0;
  for (let i = 0; i < 20 && !came; i++) { await tick(); if (!crossed && player.y >= 3200) crossed = world.now; const { songs, told } = news(); if (songs.length) { came = world.now; assert.deepEqual([songs, told], [[[36067, 130]], ["Harmony"]]); } }
  assert.ok(crossed, "they got there");
  assert.equal(came - crossed, 1);
});

test("who comes to a place unlocks its songs once, keeps them, and hears the last of them; a song that belongs there too goes on", options, async () => {
  const { player, go, news, me, leave, enter, world } = await begin(LUMBRIDGE);
  assert.deepEqual(news(), { songs: [[36067, 130]], told: ["Harmony"] });
  assert.deepEqual(await go({ x: 3251, y: 3265, plane: 0 }), { songs: [], told: [] }, "north of Lumbridge");
  assert.deepEqual(await go({ x: 3239, y: 3329, plane: 0 }), { songs: [[32998, 150]], told: ["Expanse"] });
  assert.deepEqual([known(player, 3551, 28), known(player, 3691, 1)], [0, 0]);
  assert.deepEqual(await go(VARROCK), { songs: [[34086, 135]], told: ["The Town"] });
  assert.equal(player.vars.bit(202), 1180);
  assert.deepEqual(await go(EAST), { songs: [[39020, 150]], told: ["Medieval II", "Medieval"] });
  assert.deepEqual([known(player, 3551, 28), known(player, 3691, 1)], [1, 1]);
  assert.deepEqual((await go(VARROCK)).told, []);
  const [[song], ...more] = (await go(EAST)).songs;
  assert.ok([39020, 34339].includes(song) && !more.length);
  assert.deepEqual(await go({ x: 2000, y: 3000, plane: 0 }), { songs: [], told: [] }, "nothing is known of that place");
  await go(EAST); await leave(me.session);
  const again = await enter("Ann"), news2 = again.news();
  assert.equal(known(again.player, 3691, 1), 1);
  assert.ok(of(news2, "music").length === 1 && !of(news2, "message").some((m) => /music list/.test(m.text)));
  assert.ok(world.online.length === 1);
});

test("a song plays once: the only one of a place begins again, and between several there is a minute of silence", options, async () => {
  const { player, over, go, news } = await begin(GRAVES, () => 0.3);
  news();
  assert.deepEqual(await over(5), [], "not the one that plays");
  assert.deepEqual(await over(YESTERYEAR), [[YESTERYEAR, 150]]);
  assert.deepEqual((await go(LUMBRIDGE)).songs, [[HOME[58], 130]]);
  assert.deepEqual(await over(HOME[58]), [[SILENCE, 255]]);
  assert.equal(player.vars.bit(202), 58, "the game still names it");
  assert.deepEqual(await over(HOME[58]), []);
  assert.deepEqual(await over(SILENCE), [[HOME[35], 150]]);
  player.music(7, 99); news();
  assert.deepEqual(await over(7), [[7, 99]], "what a script plays goes on and on");
  player.music(SILENCE); news();
  assert.deepEqual(await over(SILENCE), [[SILENCE, 150]], "its silence too");
  await go(GRAVES); await go(LUMBRIDGE); await over(player.vars.bit(202) === 58 ? HOME[58] : HOME[35]); player.vars.setBit(FILM, 1);
  assert.deepEqual(await over(SILENCE), [[SILENCE, 255]], "no song begins in a film");
});

test("what a script plays goes before the songs of places, and nothing begins during a film", options, async () => {
  const { player, go, news, tick } = await begin(GRAVES), home = { here: true };
  news();
  player.world.teleport(player, VARROCK); player.music(7); await tick(2);
  assert.deepEqual(news(), { songs: [[7, 150]], told: ["The Town"] }, "chosen on arriving");
  assert.deepEqual((await go(EAST)).songs, [[39020, 150]], "until the next place");
  player.musicHere(8, () => home.here); news();
  assert.deepEqual(await go(GRAVES), { songs: [], told: [] });
  home.here = false; await tick(2);
  assert.deepEqual(news().songs, [[YESTERYEAR, 150]]);
  home.here = true; player.musicHere(8, () => home.here); player.music(SILENCE); news(); home.here = false;
  assert.deepEqual((await go(VARROCK)).songs, [], "they were brought out to a silence");
  player.vars.setBit(FILM, 1);
  assert.deepEqual((await go(GRAVES)).songs, []);
  player.vars.setBit(FILM, 0); await tick(2);
  assert.deepEqual(news().songs, [[YESTERYEAR, 150]]);
});

test("the Fort and its grove have a song of their own, from the first tile inside", options, async () => {
  const { player, go, news } = await begin(GRAVES), own = () => [player.vars.bit(204), player.vars.bit(205)];
  news();
  assert.deepEqual([(await go({ x: 3305, y: 3531, plane: 0 })).songs, own()], [[[37884, 180]], [0, 0]]);
  assert.deepEqual([(await go({ x: 3305, y: 3532, plane: 0 })).songs, own()], [[[80923, 190]], [1, 1569]]);
  assert.deepEqual([(await go({ x: 3338, y: 3549, plane: 0 })).songs, own()], [[[81193, 110]], [1, 1577]]);
  assert.deepEqual([(await go({ x: 3305, y: 3531, plane: 0 })).songs, own()], [[[37884, 180]], [0, 1577]]);
});

test("the music window names the song, also when it opens later", options, async () => {
  const { player, me, tick } = await begin(GRAVES), titles = () => of(me.news(), "if_text").filter((t) => t.component === ((1416 << 16) | 7)).map((t) => t.text);
  assert.ok(titles().includes("Yesteryear"));
  player.screen.closePanel("music"); await tick(); await me.send({ type: "ready" }); titles();
  player.screen.openPanel("music"); await tick();
  assert.deepEqual(titles(), ["Yesteryear"]);
  player.world.teleport(player, LUMBRIDGE); await tick(2);
  assert.deepEqual(titles(), ["Harmony"]);
  await me.send({ type: "song_end", id: HOME[58] });
  assert.deepEqual(titles(), [" "]);
});

test("the City of Um and Draynor have their songs", options, async () => {
  const { player, go, news } = await begin(GRAVES);
  news();
  assert.deepEqual(await go({ x: 3133, y: 3294, plane: 0 }), { songs: [[2334, 80]], told: [117, 1119, 1118].map((song) => player.world.data.list(1345)!.get(song)) });
  assert.deepEqual(await go({ x: 1038, y: 1760, plane: 1 }), { songs: [[81674, 150]], told: ["Between Life and Death"] });
  assert.equal(player.vars.bit(204), 0, "no song that the place has to itself");
});
