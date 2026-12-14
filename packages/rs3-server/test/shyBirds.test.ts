// The crows of Lumbridge's cemetery and the seagulls of Port Sarim, as in the recordings (docs/mechanics/birds.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { options } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const FLY_OFF = [23470, 36186], FAR = { x: 3237, y: 3217, plane: 0 }, RAT = 47;
const isBird = ({ id }: { id: number }) => (id >= 89475 && id <= 89477) || id === 141359;
const tiles = (at: { x: number; y: number }[]) => at.map(({ x, y }) => `${x},${y}`).sort();

/** Someone who is too far away to scare any. */
async function cemetery(start = FAR) {
  const { world, tick, enter } = await playWorld({ start }), me = await enter("Scarer");
  const stand = (x: number, y: number) => me.player.moveTo({ x, y, plane: 0 });
  /** What happens to the birds in so many ticks. */
  const watch = async (ticks: number) => {
    const seen: string[] = [];
    for (let t = 1; t <= ticks; t++) {
      await tick();
      const news = me.news(), tell = (what: string, at: { x: number; y: number }[]) => { if (at.length) seen.push([t, what, ...tiles(at)].join(" ")); };
      tell("fly", news.flatMap((p) => (p.type === "animate_loc" && FLY_OFF.includes(p.animation) ? [p] : [])));
      tell("gone", news.flatMap((p) => (p.type === "locs" ? p.removed.filter(isBird) : [])));
      tell("back", news.flatMap((p) => (p.type === "locs" ? p.added.filter(isBird) : [])));
    }
    return seen;
  };
  return { world, me, stand, watch, crows: () => tiles(world.ground.map.near(3241, 3194, 0, 8).filter(isBird)) };
}

test("24 crows stay while nobody is near, and an NPC does not scare them", options, async () => {
  const { world, watch, crows } = await cemetery();
  assert.equal(crows().length, 24);
  world.npcs.spawn({ id: RAT, x: 3242, y: 3197, plane: 0 });
  assert.deepEqual(await watch(20), []);
});

test("one flies a tick after someone stands within three tiles, is gone four ticks later, and comes back to fly again", options, async () => {
  const { stand, watch } = await cemetery();
  stand(3232, 3192);
  assert.deepEqual(await watch(5), [], "four tiles away");
  stand(3233, 3192);
  assert.deepEqual(await watch(510), ["1 fly 3236,3192", "5 gone 3236,3192", "505 back 3236,3192", "506 fly 3236,3192", "510 gone 3236,3192"]);
});

test("someone who runs past scares one row after the other, as in the recording R01", options, async () => {
  const { stand, watch } = await cemetery(), seen: string[] = [];
  for (const [x, y] of [[3244, 3193], [3244, 3191], [3243, 3189], [3242, 3187], [3241, 3185], [3239, 3184], [3238, 3182]]) {
    stand(x, y);
    // only these four were left by then
    seen.push(...(await watch(1)).flatMap((line) => { const [, what, ...at] = line.split(" "), four = at.filter((tile) => /^324[34],31(91|88|87)$/.test(tile)); return four.length ? [[`from ${x},${y}`, what, ...four].join(" ")] : []; }));
  }
  assert.deepEqual(seen, [ // ticks 92 to 98
    "from 3244,3193 fly 3243,3191 3244,3191", "from 3244,3191 fly 3243,3188", "from 3243,3189 fly 3243,3187",
    "from 3241,3185 gone 3243,3191 3244,3191", "from 3239,3184 gone 3243,3188", "from 3238,3182 gone 3243,3187",
  ]);
});

test("whether they walk or run makes no difference: both scare those that are near where a tick ends", options, async () => {
  for (const run of [false, true]) {
    const { me, stand, crows } = await cemetery();
    stand(3231, 3192);
    me.player.run = run;
    await me.send({ type: "walk", x: 3234, y: 3192 }, 8);
    assert.equal(crows().length, 23);
  }
});

test("seagulls let people come closer, are gone sooner, and come back one by one", options, async () => {
  const { stand, watch } = await cemetery({ x: 3030, y: 3217, plane: 0 });
  stand(3017, 3213);
  assert.deepEqual(await watch(5), [], "three tiles away");
  stand(3017, 3215); // the one at 3014,3214 is three away
  const seen = await watch(150);
  assert.deepEqual(seen.slice(0, 2), ["1 fly 3015,3217 3019,3216", "4 gone 3015,3217 3019,3216"]);
  const back = seen.filter((line) => line.includes("back"));
  assert.ok(back.length && back.every((line) => parseInt(line) >= 4 + 118 && parseInt(line) <= 4 + 141), back.join());
});
