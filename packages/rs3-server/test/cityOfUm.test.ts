// Who is in the City of Um for whom (skipped without the local mirror).
import { test } from "node:test";
import assert from "node:assert/strict";
import { peopleOfUm } from "../src/content/npcs/cityOfUm.ts";
import { options } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const SITE = { x: 1038, y: 1760, plane: 1 }, STAGE = 53549, DONE = 70, SHOPS = 53604, BANK = 53625, ICTHLARIN = 53634, TAVIA = 53636, PUB = 53628;

test("the first people of the City of Um come with the end of Necromancy!, the others with the level", options, async () => {
  const { enter } = await playWorld({ start: SITE }), { player } = await enter("Ann"), shown = () => [SHOPS, BANK, ICTHLARIN, TAVIA, PUB].map((varbit) => player.vars.bit(varbit));
  assert.deepEqual(shown(), [0, 0, 0, 0, 0]);
  player.skills.addXp("necromancy", 5000);
  assert.deepEqual(shown(), [0, 0, 0, 0, 1], "a level alone does not bring them");
  player.vars.setBit(STAGE, DONE - 5); peopleOfUm(player);
  assert.deepEqual(shown(), [0, 0, 0, 0, 1]);
  player.vars.setBit(STAGE, DONE); peopleOfUm(player);
  assert.deepEqual(shown(), [1, 1, 1, 1, 1]);
});
