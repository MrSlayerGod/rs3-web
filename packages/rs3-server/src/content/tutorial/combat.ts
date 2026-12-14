import type { Player } from "../../player.ts";
import { Item, Person } from "./ids.ts";
import type { Tutorial } from "./index.ts";
import { go, guide, guided, notYet, objectiveOf, provide, setObjective, stepOf } from "./progress.ts";

/** Ticks between the end of a rat and what the tutor says about it. */
const SOON = 1;
const REWARD = 45, ARROWS = 50;
const Objective = { wearBow: 4522, wearArrows: 4523, shoot: 4524 };

/** Steps 64 to 70: killing a rat with the dagger and another one with the bow. */
export function combat({ game, texts }: Tutorial) {
  game.fighter(Person.rat, { flinch: 33923, death: 33929, falls: 4, respawn: 20, mayAttack: (player) => allowed(player, 66) });

  game.onTalk(Person.combat, guided(async (player) => {
    const say = (conversation: string, ...pages: number[]) => texts.say(player, conversation, ...pages);
    if (stepOf(player) === 64) {
      await say("tut6_combat@64", 1);
      go(player, 66, 3937);
      guide(player);
    }
    if (stepOf(player) === 66) return say("tut6_combat@64", 2);
    if (stepOf(player) === 68) {
      await say("tut6_combat@68.2", 1, 2, 3);
      go(player, 69, Objective.wearBow);
    }
    if (stepOf(player) === 69 && provide(player, Item.bow, [Item.arrows, ARROWS])) {
      player.sound(9704, { volume: 150 });
      return say("tut6_combat@68.2", 4);
    }
    await (stepOf(player) === 69 ? say("tut6_combat@69", 1) : say("tut6_combat@69.2", 2));
  }));

  game.onEquip((player, item) => {
    if (stepOf(player) !== 69) return;
    if (player.worn.has(Item.bow) && player.worn.has(Item.arrows)) player.start(() => armed(player));
    else {
      if (item === Item.bow) setObjective(player, Objective.wearArrows);
      guide(player);
    }
  });
  const armed = guided(async (player) => {
    if (objectiveOf(player) === Objective.shoot) return;
    setObjective(player, Objective.shoot);
    await texts.say(player, "tut6_combat@69", 1);
  });

  game.onNpcDeath((player, { type }) => {
    if (type !== Person.rat) return;
    if (stepOf(player) === 66) player.start(() => firstRat(player));
    if (stepOf(player) === 69 && player.weapon === Item.bow) player.start(() => secondRat(player));
  });
  const firstRat = guided(async (player) => {
    go(player, 68, 3938);
    for (const skill of ["attack", "defence", "strength", "constitution"] as const) player.skills.addXp(skill, REWARD);
    await player.delay(SOON);
    await texts.say(player, "tut6_combat@68", 1);
  });
  const secondRat = guided(async (player) => {
    go(player, 70, 3939);
    for (const skill of ["defence", "constitution", "ranged"] as const) player.skills.addXp(skill, REWARD);
    await player.delay(SOON);
    await texts.say(player, "tut6_combat@69.2", 2);
  });
}

/** For `mayAttack`: says so when it is too early. */
export function allowed(player: Player, step: number) {
  if (stepOf(player) >= step) return true;
  notYet(player);
  return false;
}
