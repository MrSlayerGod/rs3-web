import type { Content } from "../../content.ts";
import type { Npc } from "../../npc.ts";
import type { Player } from "../../player.ts";
import { questState } from "../../quests.ts";
import { FULL } from "../../repeat.ts";
import { makeAt, type Place } from "../skills/making.ts";

const AGGIE = 922;
/** The window's list of her three dyes, with her prices [C enum 17453]; what "Make" tells the player is param 8318 of each dye, the game's own line. */
const DYES = 17453, TOLD = 8318;
/** The cache's `aggie_dye_making`. */
const STIRS = 4352;

const REDBERRIES = 1951, ONION = 1957, WOAD = 1793;
const Dye = { red: 1763, yellow: 1765, blue: 1767, orange: 1769, green: 1771, purple: 1773 } as const;
/** Two dyes that give a third (wiki "Dyes" revision 37342728), and the cache's animations `mixing_dyes_...` for it. */
const MIXED = [[Dye.red, Dye.yellow, Dye.orange, 4349], [Dye.blue, Dye.yellow, Dye.green, 4350], [Dye.red, Dye.blue, Dye.purple, 4348]] as const;
/** Goblin mail: the plain one, and that of each dye. Any colour can be dyed over (wiki "Goblin Diplomacy" revision 37326754). */
export const Mail = { plain: 288, red: 9054, yellow: 9056, blue: 287, orange: 286, green: 9057, purple: 9058 } as const;
const MAILS = [...Object.values(Mail), 9055, 9059, 11791]; // black, pink and white ones as well

/** `human_pickupfloor`, as for wheat. */
const PICK = 827;
/** DOCUMENTED: an onion is back after 30 seconds (wiki "Onion (scenery)" revision 37271819); a bush has two bunches and is full again two minutes after the last was picked ("Redberry bush" revision 37266649). */
const ONIONS = 3366, ONION_TICKS = 50, Bush = { full: 23628, one: 23629, empty: 23630 } as const, BUSH_TICKS = 200;

/**
 * Aggie of Draynor Village and her dyes (wiki "Aggie" revision 37341561), the wild plants they are made of, and what dyes
 * are used on. All of it is for everyone, with or without Goblin Diplomacy. Our words.
 * UNRESOLVED: the seed that an onion plant gives now and then, whose chance the wiki does not have.
 */
export default function aggie(game: Content) {
  const pot = (player: Player, npc: Npc): Place => ({
    menus: [DYES], names: ["Aggie"], there: () => player.near(npc, 2),
    outcome({ item, amount }) {
      npc.animate(STIRS);
      return { item, amount, xp: true, message: String(player.world.data.item(item)?.params[TOLD] ?? "") };
    },
  });
  /** She stands still meanwhile. */
  const dyes = (player: Player, npc: Npc, item?: number) => { player.talkTo(npc); return makeAt(player, pot(player, npc), item); };
  game.onNpc(AGGIE, "Make dyes", (player, npc) => dyes(player, npc));
  game.onItemOnNpc([REDBERRIES, ONION, WOAD], AGGIE, (player, { id }, npc) => dyes(player, npc, id));

  game.onTalk(AGGIE, async (player, aggie) => {
    await aggie.say("Mind the cauldron, dear. It bites on some days. What can I do for you?", "happy");
    const answers = ["I would like some dye.", "What do you make it from, and where is that?", "So you are a witch?", "I'll leave you to your cauldron."];
    for (;;) {
      const answer = await player.choice(answers);
      await player.say(answers[answer], answer === 3 ? "calm" : "asking");
      if (answer === 0) {
        await aggie.say("Red takes three redberries, yellow two onions, and blue two woad leaves. And five coins a bottle, for the stirring.");
        if (typeof aggie.npc !== "number") await dyes(player, aggie.npc);
        return;
      } else if (answer === 1) {
        await aggie.say("Onions grow just south of the bank here. Redberries grow on two wild bushes in the woods south-east of Varrock.");
        await aggie.say("And woad you get from Wyson, the gardener in Falador Park. Don't let him talk you into his first price!", "laughing");
        if (questState(player, "Goblin Diplomacy") === "going") await aggie.say("Orange? That I don't make. Pour red and yellow together, and you have it.");
      } else if (answer === 2) await aggie.say("What gave me away? The hat, or the thing in the cauldron that is looking at you?", "laughing");
      else return;
    }
  });

  for (const [first, second, mixed, animation] of MIXED) game.onItemOnItem(first, second, (player, one, other) => {
    const { backpack } = player;
    player.animate(animation);
    backpack.set(one.slot, null);
    backpack.set(other.slot, { id: mixed, amount: 1 });
    player.message(`You mix the two dyes, and they turn ${colourOf(mixed)}.`);
  });
  for (const colour of Object.keys(Dye) as (keyof typeof Dye)[]) game.onItemOnItem(Dye[colour], MAILS, (player, dye, mail) => {
    if (mail.id === Mail[colour]) { player.message(`That mail is ${colour} already.`); return; }
    player.backpack.set(dye.slot, null);
    player.backpack.set(mail.slot, { id: Mail[colour], amount: 1 });
    player.message(`You dye the goblin mail ${colour}.`);
  });

  /** Bends down for it; true when it is still there and has room. */
  const picks = async (player: Player, item: number, there: () => boolean) => {
    if (!player.backpack.space(item)) { player.message(FULL); return false; }
    player.animate(PICK);
    await player.delay(1);
    return there() && player.backpack.add(item) > 0;
  };
  game.onLoc(ONIONS, "Pick", async (player, plant) => {
    const { locs } = player.world;
    if (!(await picks(player, ONION, () => locs.has(plant)))) return;
    locs.replace(plant, null, ONION_TICKS);
    player.message("You pull an onion out of the ground.");
  });
  for (const [bush, left] of [[Bush.full, Bush.one], [Bush.one, Bush.empty]] as const) game.onLoc(bush, "Pick from", async (player, loc) => {
    const { world } = player;
    if (!(await picks(player, REDBERRIES, () => world.locs.has(loc)))) return;
    const now = world.locs.replace(loc, left)!;
    world.after(BUSH_TICKS, () => { if (world.locs.has(now)) world.locs.replace(now, Bush.full); }); // unless somebody picked again meanwhile
    player.message("You pick some redberries.");
  });
  game.onLoc(Bush.empty, "Pick from", (player) => player.message("There are no berries left on this bush. They will grow again."));
}
const colourOf = (dye: number) => (Object.keys(Dye) as (keyof typeof Dye)[]).find((colour) => Dye[colour] === dye);
