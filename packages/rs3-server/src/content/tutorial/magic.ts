import type { Player } from "../../player.ts";
import { chooseMode } from "../creation.ts";
import { allowed } from "./combat.ts";
import { dragonFliesOver } from "./cutscene.ts";
import { Item, Person } from "./ids.ts";
import type { Tutorial } from "./index.ts";
import { allUnlocked, bringUp, go, guide, guided, objectiveOf, provide, setObjective, stepOf } from "./progress.ts";
import { spellIsSet } from "./whatNext.ts";

/** Varbit: the page of the ability book that is open. */
const BOOK_PAGE = 27697, MAGIC_PAGE = 2;
/** Varbit: the player may teleport to Lumbridge. */
const LUMBRIDGE_LODESTONE = 35;
const RUNES = 10;
/** A new chicken appears in a puff of smoke. */
const CHICKEN_BACK = 3, PUFF = 86, PUFF_SOUND = 5525;
const Objective = { wearStaff: 4527, setSpell: 4528, attack: 4529 };

/** Steps 92 to 98: the magic instructor, a chicken, and the dragon; and the ironman tutor on the way. */
export function magic({ game, texts }: Tutorial) {
  game.onTalk(Person.magic, guided(async (player) => {
    const say = (conversation: string, ...pages: number[]) => texts.say(player, conversation, ...pages);
    if (stepOf(player) === 92) {
      await say("tut6_magic@92", 1, 2);
      player.vars.setBit(BOOK_PAGE, MAGIC_PAGE);
      go(player, 94);
      go(player, 95, 3948, 3949);
      bringUp(player, "abilities");
    }
    if (stepOf(player) === 95) {
      await say("tut6_magic@92", 3, 4, 5);
      go(player, 96, Objective.wearStaff);
    }
    if (stepOf(player) === 96) {
      if (provide(player, Item.staff, [Item.airRune, RUNES])) {
        player.sound(9704, { volume: 150 });
        return say("tut6_magic@92", 6);
      }
      return player.worn.has(Item.staff) ? say("tut6_magic@96", spellIsSet(player) ? 2 : 1) : say("tut6_magic@92", 5);
    }
    if (stepOf(player) === 97) {
      if (!allUnlocked(player)) return dragon(player);
      await say("tut6_magic@97.3", 1, 2, 3, 4, 5, 6, 7, 8);
      player.vars.setBit(LUMBRIDGE_LODESTONE, 1);
      go(player, 98, 3950);
      return;
    }
    await say("tut6_magic@97.3", 8);
  }));
  async function dragon(player: Player) {
    await texts.say(player, "tut6_magic@97", 2);
    await dragonFliesOver(player, texts);
    await texts.say(player, "tut6_magic@97.2", 1);
  }

  game.onEquip((player, item) => {
    if (stepOf(player) !== 96 || item !== Item.staff) return;
    if (objectiveOf(player) === Objective.wearStaff) setObjective(player, spellIsSet(player) ? Objective.attack : Objective.setSpell);
    player.start(() => staffInHand(player));
  });
  const staffInHand = guided(async (player) => {
    bringUp(player, "abilities");
    await texts.say(player, "tut6_magic@96", spellIsSet(player) ? 2 : 1);
  });
  game.onSpell((player) => {
    if (stepOf(player) !== 96 || !player.worn.has(Item.staff)) return;
    setObjective(player, Objective.attack);
    bringUp(player, "achievements");
    player.start(() => readyToAttack(player));
  });
  const readyToAttack = guided(async (player) => {
    guide(player);
    await texts.say(player, "tut6_magic@96", 2);
  });

  game.fighter(Person.chicken, { death: 3806, respawn: CHICKEN_BACK, mayAttack: (player) => allowed(player, 96) });
  game.onNpcDeath((player, npc, most) => {
    if (npc.type !== Person.chicken) return;
    if (most) player.world.after(CHICKEN_BACK + 1, () => {
      npc.graphic(PUFF);
      for (const p of player.world.online) if (p.near(npc, 6)) p.sound(PUFF_SOUND, { volume: 160, at: { x: npc.x, y: npc.y, plane: npc.plane, range: 6 } });
    });
    if (stepOf(player) === 96 && player.weapon === Item.staff && spellIsSet(player)) player.start(() => chickenDead(player));
  });
  const chickenDead = guided(async (player) => {
    go(player, 97, 4530);
    await player.delay(1);
    await texts.say(player, "tut6_magic@97", 1);
    guide(player);
    await dragon(player);
  });

  // --- the ironman tutor, who can be left out

  game.onTalk(Person.ironman, async (player) => {
    const menu = "group_ironman_tutor_tutorial@92.2", aboutMode = [[4], [6], [8, 9], [11]];
    await texts.say(player, menu, 1);
    while (true) {
      const wish = await texts.ask(player, menu, 2);
      if (wish === 1) chooseMode(player);
      if (wish !== 0) return;
      for (let mode = await texts.ask(player, menu, 3); mode in aboutMode; mode = await texts.ask(player, menu, 3)) await texts.say(player, menu, ...aboutMode[mode]);
    }
  });
}
