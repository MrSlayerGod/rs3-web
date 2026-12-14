import { openBank } from "../../bank.ts";
import type { Player } from "../../player.ts";
import { announce } from "../skills/announce.ts";
import { closePanel } from "../guidePanel.ts";
import { Item, Person, Thing } from "./ids.ts";
import type { Tutorial } from "./index.ts";
import { bringUp, go, guide, guided, notYet, stepOf } from "./progress.ts";
import { door } from "./scenery.ts";
import { PRAYER_PANEL } from "./whatNext.ts";

const BANK = 517, GIFT = 25;
const PRAY = 22755, PRAYER_SOUND = 10423;

/** Steps 72 to 92: the bank with the financial advisor, and the altar with the prayer instructor. */
export function temple({ game, texts, onRead }: Tutorial) {
  game.onTalk(Person.finance, guided(async (player) => {
    if (stepOf(player) === 72) {
      await texts.say(player, "tut6_finance@72", 1, 2, 3, 4, 5, 6);
      go(player, 74, 3941);
      bringUp(player, "backpack");
    } else await (stepOf(player) === 74 ? texts.say(player, "tut6_finance@72", 6) : texts.say(player, "tut6_finance@76", 1));
  }));

  const bank = guided(async (player) => {
    if (stepOf(player) < 74) { notYet(player); return; }
    if (stepOf(player) === 74 && !player.bank.has(Item.coins)) player.bank.add(Item.coins, GIFT);
    closePanel(player);
    openBank(player);
    if (stepOf(player) > 74) return;
    try { await player.until(() => !player.screen.isOpen(BANK)); } finally { go(player, 76, 3942); }
    guide(player);
    await texts.say(player, "tut6_finance@76", 1);
  });
  game.onLoc(Thing.bankBooth, "Bank", bank);
  game.onNpc(Person.banker, "Bank", bank);
  door(game, { open: { [Thing.financeDoor]: Thing.openDoor }, from: 76, to: 78, objective: 3943 });

  game.onTalk(Person.prayer, guided(async (player) => {
    const say = (conversation: string, ...pages: number[]) => texts.say(player, conversation, ...pages);
    if (stepOf(player) === 78) {
      await say("tut6_prayer@78", 1, 2);
      go(player, 80, 3944);
      go(player, 82, 3945);
      bringUp(player, "prayer");
      return;
    }
    if (stepOf(player) === 82) return say("tut6_prayer@78", 2);
    if (stepOf(player) === 83) return aboutAltars(player);
    if (stepOf(player) === 85) return say("tut6_prayer@83", 2);
    if (stepOf(player) === 88) return afterPraying(player);
    await say("tut6_prayer@88", 2);
  }));
  onRead(PRAYER_PANEL, (player) => {
    go(player, 83, 4525);
    player.start(() => aboutAltars(player));
  });
  const aboutAltars = guided(async (player) => {
    await texts.say(player, "tut6_prayer@83", 1);
    go(player, 85, 4526);
    await texts.say(player, "tut6_prayer@83", 2);
  });

  game.onLoc(Thing.altar, "Pray", guided(async (player) => {
    if (stepOf(player) < 85) { notYet(player); return; }
    player.message(texts.message(85, 1));
    player.sound(PRAYER_SOUND, { delay: 30 });
    player.animate(PRAY);
    await player.delay(2);
    player.restorePrayer();
    announce(player, texts.message(85, 2));
    await player.delay(4);
    if (stepOf(player) !== 85) return;
    go(player, 86, 3946);
    go(player, 88);
    guide(player);
    await afterPraying(player);
  }));
  async function afterPraying(player: Player) {
    await texts.say(player, "tut6_prayer@88", 1);
    go(player, 90, 3945, 3946);
    bringUp(player, "achievements");
    await texts.say(player, "tut6_prayer@88", 2);
  }
  door(game, { open: { [Thing.prayerDoor]: Thing.openDoor }, from: 88, to: 92, objective: 3947 });
}
