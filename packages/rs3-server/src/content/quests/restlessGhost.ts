import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import type { Content, MonsterSpell } from "../../content.ts";
import type { Npc } from "../../npc.ts";
import type { Player, Speaker } from "../../player.ts";
import { award, owns } from "../../quests.ts";
import type { World } from "../../world.ts";
import { AERECK } from "../npcs/fatherAereck.ts";
import { STRIKE } from "../monsters.ts";
import { AMULET, URHNEY } from "../npcs/fatherUrhney.ts";
import { achieve, celebrate } from "../questBook.ts";
import { COFFIN, COFFIN_AT, FLYING, GHOST, ghostMovesOn, GHOST_STANDS, OPEN_COFFIN } from "./restlessGhost/farewell.ts";

const SKULL = 553, BONES = 526, ANCIENT_BONES = 15410, LAMP = 41379;
/** "Aereck's Old Bones": they are his, though they come with the rest [C]. */
const OLD_BONES = 2112;
/** Values of varp 2324, each with what has just happened [C: T268, T392, T488, T554, T601]. Having found the skull is none of them: that is seen from what the player has. */
const Stage = { begun: 1, amulet: 2, told: 3, skull: 4 } as const;

/** Varbit 10790 shows each player the coffin with a skull in it, or without [C]; 10794 says that Aereck's bones were given. */
const SKULL_INSIDE = 10790, BONES_GIVEN = 10794;
/** The lid: how the player and the coffin move, how long that takes, and what is heard. Then the ghost flies out, and stands there a tick later [C: T452 to T457]. */
const Lid = { player: 21101, coffin: 22739, sound: 4266, ticks: 4 }, Comes = { sound: 27519, from: { x: 3250, y: 3193 }, flight: { id: FLYING, start: 28, end: 56, angle: 15, progress: 32, fromHeight: 40, toHeight: 0 } }, Stands = { animation: 4019, sound: 28935 };
/** Ticks that it stays open, and that it does at least from the moment somebody talks to the ghost. UNRESOLVED, both are ours; it was still open after 138. */
const OPEN_TICKS = 150, TALK_TICKS = 300, NEAR = 15;

/** The rocks in the swamp; varbit 10791 shows them with the skull, also before anybody told of it, without it, and after the end as rocks that nobody can search [C]. */
const ROCKS = 47713, ROCKS_STATE = 10791, Rocks = { skull: 0, empty: 1, plain: 2 } as const;
const PICK_UP = 24910, PICK_UP_TICKS = 2, PUT_IN = 832;
/** Urhney hands over the amulet. */
const PICKED = 7194;

const WARLOCK = 459, WARLOCK_STANDS = { x: 3237, y: 3144, plane: 0 };
/** Animations that the cache names for its set (`human_skeleton_*`), and the dust of its coming. */
const Skeleton = { magic: 35221, flinch: 35224, death: 35205, falls: 6, rises: 35216, dust: 3251 };
/** He goes by himself "after a while" (wiki); UNRESOLVED after how long. Never in the middle of a fight. */
const WARLOCK_STAYS = 200, LOOK_AGAIN = 20;
/** UNRESOLVED: what it casts; the wiki only says magic. Here it is the blast of a dark wizard, with its own movement. */
const SPELL: MonsterSpell = { ...STRIKE, cast: { animation: Skeleton.magic, sound: STRIKE.cast.sound } };

/**
 * The Restless Ghost. CAPTURE_VERIFIED: R13 T251 to T643, with its steps, movements, sounds and film; the ways that it did not go are
 * from the wiki ("Transcript:The Restless Ghost", "Rocks (The Restless Ghost)" revision 37333346, "Skeleton warlock" revision 37145329, "Ghostspeak
 * amulet" revision 37240043). The words are ours. Who the ghost, the coffin and the rocks are for is worked out from the quest's stage each time.
 */
export default function restlessGhost(game: Content) {
  const quest = game.quest(27, {
    picture: SKULL, jingle: [8695, 21096],
    reward(player) {
      award(player, LAMP);
      award(player, ANCIENT_BONES, 5);
    },
    journal(player) {
      const stage = quest.stage(player), past = (other: number) => stage > other, { backpack, bank } = player;
      return [
        { text: "*Father Aereck* of *Lumbridge Church* has a ghost in his graveyard. I promised to look into it.", done: true }, " ",
        { text: "His old friend *Father Urhney* knows all about ghosts. He lives in a hut in the *swamp*, south of the church and then west.", done: past(Stage.begun) },
        ...(past(Stage.begun) ? [{ text: "Urhney gave me an *amulet of ghostspeak*. I should wear it, open the *coffin* in the graveyard south of the church, and ask the *ghost* what keeps it here.", done: past(Stage.amulet) }] : []),
        ...(quest.at(player, Stage.amulet) && !owns(player, AMULET) ? ["I no longer have the amulet. *Father Urhney* may have another one."] : []),
        ...(past(Stage.amulet) ? [{ text: "The ghost lost its head to a *warlock* while it was mining, and was buried without it. I should search the *rocks* just south-east of the *mine in the swamp*, south of the graveyard.", done: past(Stage.told) || owns(player, SKULL) }] : []),
        ...(past(Stage.told) || quest.at(player, Stage.told) && owns(player, SKULL) ? [{ text: "I found the *muddy skull*. It belongs in the open *coffin* in the graveyard.", done: past(Stage.told) }] : []),
        ...(quest.at(player, Stage.told) && !backpack.has(SKULL) && bank.has(SKULL) ? ["The skull is in my *bank*."] : []),
        ...(quest.at(player, Stage.skull) ? ["The skull is back where it belongs. I should open the *coffin* once more and see whether the *ghost* has found its rest."] : []),
        ...(quest.isDone(player) ? [" ", "<col=EB981F>The ghost has its head back, and has gone where it wanted to go."] : []),
      ];
    },
  });

  // what each player sees of the coffin and the rocks, and what else the live game remembers
  const ending = new WeakSet<Player>(), gone = (player: Player) => quest.isDone(player);
  game.keepBit(ROCKS_STATE, (player) => (gone(player) ? Rocks.plain : quest.at(player, Stage.skull) || quest.isGoing(player) && owns(player, SKULL) ? Rocks.empty : Rocks.skull));
  game.keepBit(SKULL_INSIDE, (player) => gone(player) || quest.at(player, Stage.skull));
  game.keepBit(BONES_GIVEN, gone);
  /**
   * Until 2026-12-14 stage 4 meant that the skull was found. Such a player still has it, or has lost it, and then the rocks showed it again; now
   * it lies in the coffin at 4 and the rocks are empty. So whoever comes with one of the two is at 3.
   */
  game.onEnter((player) => {
    if (quest.at(player, Stage.skull) && (owns(player, SKULL) || player.vars.bit(ROCKS_STATE) !== Rocks.empty)) player.vars.set(quest.config.progress[0].id, Stage.told);
  });

  // --- Father Aereck

  game.onTalk(AERECK, { ask: quest, when: (player) => quest.isNew(player), async run(player, aereck) {
    await player.say("You look as if you could do with some help.", "happy");
    await aereck.say("There is something in my graveyard. It moans. I have buried half of Lumbridge, and not one of them ever did that.", "scared");
    if (!(await quest.offer(player))) return;
    await quest.accepted(player, async () => {
      await player.say("I'll see what I can do about your ghost.", "happy");
      await aereck.say("You will? Bless you! I would go myself, but somebody has to stay here and hold the door shut.", "happy");
      await aereck.say("Ask Father Urhney. We learned to be priests together, and he read every book on ghosts while I hid from the pictures.");
      await aereck.say("I am Aereck, should he ask who sent you. He will ask.", "happy");
      await player.say("I'll tell him.", "happy");
      await aereck.say("He has a hut in the swamp. Leave by the south gate of the graveyard, follow the shore to the mine, and then go west.");
      await player.say("South, the mine, then west. I'm on my way.");
    });
  } });
  game.onTalk(AERECK, { ask: quest, when: (player) => quest.isGoing(player), async run(player, aereck) {
    await aereck.say("Is it gone? Please say that it is gone.", "scared");
    if (quest.at(player, Stage.begun)) {
      await player.say("Not yet. Where was Father Urhney again?", "asking");
      await aereck.say("In the swamp: out of the graveyard to the south, along the shore to the mine, then west to his hut.");
    } else if (quest.at(player, Stage.amulet)) {
      await player.say("Father Urhney says that somebody should talk to it.");
      await aereck.say("Somebody, yes. Not me! Its coffin is in the south-east of the graveyard, beside the catacombs.", "scared");
    } else if (quest.at(player, Stage.told) && !owns(player, SKULL)) {
      await player.say("It can't rest without its head. I am going to look for it at the mine.");
      await aereck.say("Without its... Excuse me, I have to sit down.", "shocked");
    } else if (quest.at(player, Stage.told)) {
      await player.say("I found its skull. It only has to go back into the coffin.", "happy");
      await aereck.say("You carry it around with you? In my church? Put it back, quickly!", "shocked");
    } else {
      await player.say("Its skull is in the coffin again. I'll go and see whether that was all.");
      await aereck.say("Do! And then come and tell me. From the other side of the door, if it was not.", "scared");
    }
  } });

  // --- Father Urhney. One gets to it by a line of its own, not by "Talk about ..." (quick guide)

  game.onTalk(URHNEY, { ask: "I am here for Father Aereck.", when: (player) => quest.at(player, Stage.begun), async run(player, urhney) {
    await player.say("I am here for Father Aereck. He could do with your advice.", "neutral");
    await urhney.say("Aereck! I am gone for a few months and he is in trouble again. What is it now?", "angry");
    const answers = ["Something dead walks among his graves.", "Does he get into trouble often?"];
    if ((await player.choice(answers)) === 1) {
      await player.say(answers[1], "asking");
      await urhney.say("Ask who he called when he had locked himself in the bell tower. Twice.", "angry");
      await urhney.say("But you did not walk through a swamp for that story. What does he want?", "angry");
    }
    await player.say(answers[0], "neutral");
    await urhney.say("And he hides in his church, of course.", "angry");
    await urhney.say("He had the same teachers as I had! He could have listened to one of them.", "angry");
    await urhney.say("Oh, Aereck...", "grieving");
    await urhney.say("I can't come. I swore to stay in this swamp until my two years of prayer are over, and I have only just begun.", "angry");
    await urhney.say("But you need not go there with empty hands. Here, take this.", "neutral");
    if (!quest.advance(player, Stage.amulet)) return;
    player.sound(PICKED);
    award(player, AMULET);
    await player.objectBox(AMULET, "You get an amulet from Father Urhney.");
    await urhney.say("An amulet of ghostspeak. Without it you won't understand a word.", "neutral");
    await urhney.say("Put it on, and listen. A ghost is no riddle: it stays because it left something undone.", "neutral");
    await urhney.say("Find out what, do it for the poor thing, and it should go by itself. I promise nothing. I have only read about it.", "neutral");
    await player.say("Then I'll go and listen. Thank you.", "neutral");
  } });
  // also long after the quest: others ask for the amulet too
  game.onTalk(URHNEY, { ask: "Do you have another amulet for me?", when: (player) => (quest.isDone(player) || quest.isGoing(player) && !quest.at(player, Stage.begun)) && !owns(player, AMULET), async run(player, urhney) {
    await player.say("Do you have another amulet for me? Mine is gone.", "confused");
    await urhney.say("Already? They all do. I have a box full of them under the bed. Put this one on, and leave it on.", "laughing");
    if (owns(player, AMULET)) return;
    award(player, AMULET);
    await player.objectBox(AMULET, "You get another amulet from Father Urhney.");
  } });
  game.onTalk(URHNEY, { ask: quest, when: (player) => quest.at(player, Stage.amulet, Stage.told, Stage.skull) && owns(player, AMULET), async run(player, urhney) {
    if (quest.at(player, Stage.amulet)) {
      await player.say("What was I to do with the amulet?", "asking");
      await urhney.say("Wear it! Around your neck, not in your bag. Then open the coffin in Aereck's graveyard and ask the ghost what it wants.");
    } else if (quest.at(player, Stage.skull)) {
      await player.say("The ghost's skull is in its coffin again.");
      await urhney.say("Then why do you stand here? Go back, open the lid and let it say its goodbye.");
    } else {
      await player.say("The ghost has lost its head.");
      await urhney.say("That would keep me up as well. Bring the skull back to where the rest of it lies.", "laughing");
    }
  } });

  // --- the coffin, and the ghost that is there while it is open. Both are the same for everyone who is at it

  const openCoffin = (world: World) => world.locs.find(OPEN_COFFIN, COFFIN_AT);
  const stayOpen = (world: World) => { const coffin = openCoffin(world); if (coffin) world.locs.stay(coffin, TALK_TICKS); };
  /** The tick in which it stands there. */
  let comes = 0;
  // [I]: who has given it its rest does not see it any more; everybody else does, as nobody knows better
  game.npcSpawn({ id: GHOST, ...GHOST_STANDS, when: (player) => !gone(player) && !ending.has(player) && player.world.now >= comes && !!openCoffin(player.world) });

  game.onLoc(COFFIN, "Open", async (player, coffin) => {
    const { world } = player;
    player.message("You push the lid off the coffin.");
    player.sound(Lid.sound);
    player.animate(Lid.player);
    world.locs.animate(coffin, Lid.coffin);
    await player.uninterrupted(() => player.delay(Lid.ticks));
    if (!world.locs.has(coffin)) return; // somebody else was as quick
    comes = world.now + 1;
    world.locs.replace(coffin, OPEN_COFFIN, OPEN_TICKS);
    if (openCoffin(world)) ghostComes(player); // the map has such coffins in other places too
  });
  function ghostComes(player: Player) {
    const { world } = player, { from, flight, sound } = Comes, middle = (at: number) => at * 2 + 1;
    if (gone(player)) return;
    player.sound(sound);
    for (const p of world.online) if (!gone(p) && p.near(GHOST_STANDS, NEAR)) p.send({ type: "projectile", plane: GHOST_STANDS.plane, fromX: middle(from.x), fromY: middle(from.y), toX: middle(GHOST_STANDS.x), toY: middle(GHOST_STANDS.y), to: [], ...flight });
    world.after(1, () => {
      world.npcs.all.find((npc) => npc.type === GHOST && !npc.owner)?.animate(Stands.animation);
      if (world.online.includes(player)) player.sound(Stands.sound);
    });
  }
  /** The lid goes on again, unless somebody else is still busy there. */
  function closeCoffin(player: Player) {
    const { world } = player;
    if (!world.online.some((p) => p !== player && p.scripts.running && p.near(COFFIN_AT, 3))) world.locs.restore(({ id, x, y, plane }) => [COFFIN, OPEN_COFFIN].includes(id) && x === COFFIN_AT.x && y === COFFIN_AT.y && plane === COFFIN_AT.plane);
  }
  const atGrave = ({ x, y }: PlacedLoc) => x === COFFIN_AT.x && y === COFFIN_AT.y;

  game.onItemOnLoc(SKULL, COFFIN, (player) => player.message("The lid is on. You have to open the coffin first."));
  const lookInside = (player: Player) => player.messageBox(gone(player) ? "The bones lie still, and they are all there." : "There are old bones inside. Something is not right: they end at the neck.");
  game.onLoc(OPEN_COFFIN, "Search", lookInside);
  game.onLoc(OPEN_COFFIN, "Search", { ask: quest, when: (player) => quest.at(player, Stage.told) && player.backpack.has(SKULL), async run(player, coffin) {
    if (!atGrave(coffin)) { await lookInside(player); return; }
    stayOpen(player.world);
    await player.objectBox(SKULL, "There are old bones inside, and they end at the neck. You know what is missing.");
    if ((await player.choice(["Put the skull in the coffin.", "Not yet."])) === 0) await putBack(player);
  } });
  game.onItemOnLoc(SKULL, OPEN_COFFIN, { ask: quest, when: (player) => quest.at(player, Stage.told), run: (player, _, coffin) => (atGrave(coffin) ? putBack(player) : player.message("These are somebody else's bones.")) });
  // who left before the ghost had gone
  game.onLoc(OPEN_COFFIN, "Search", { ask: quest, when: (player) => quest.at(player, Stage.skull), run: (player, coffin) => (atGrave(coffin) ? farewell(player) : lookInside(player)) });

  game.onTalk(GHOST, async (player, ghost) => {
    stayOpen(player.world);
    if (quest.at(player, Stage.skull)) { await farewell(player); return; }
    await player.say("Good day, ghost. Are you well?", "neutral");
    if (!player.worn.has(AMULET)) {
      await ghost.say("Woooo. Wooo wooo woooooo!", "neutral");
      await player.say(player.backpack.has(AMULET) ? "Not a word. That amulet may help more around my neck." : "I don't understand a word of that.", "confused");
      return;
    }
    if (!quest.isGoing(player)) { await ghost.say("No. But it was kind of you to ask. The priest over there never does.", "neutral"); return; }
    if (quest.at(player, Stage.told)) {
      await ghost.say("Have you found it? My head, I mean. I miss the hat as well, but the head more.", "asking");
      if (!owns(player, SKULL)) {
        await player.say("Not yet. Where was it?", "asking");
        await ghost.say("Where the warlock got me: at the mine in the swamp. Try the rocks at its south-east side.", "neutral");
      } else if (player.backpack.has(SKULL)) {
        await player.say("Is this you?", "asking");
        await ghost.say("That is it! That is my face! Quick, put it into the coffin with the rest of me.", "happy");
      } else {
        await player.say("I have, but not here with me.");
        await ghost.say("Then please fetch it, and put it into my coffin. I am not going anywhere.", "neutral");
      }
      return;
    }
    await ghost.say("Could be better. Could be a lot better.", "neutral");
    await player.say("Why, what is wrong?", "asking");
    await ghost.say("You answered me. Did that sound like words to you?", "neutral");
    if (!(await theyTalk(player, ghost))) return;
    await player.say("Your head? I am looking at it. At what is behind it too, but it is there.", "neutral");
    await ghost.say("That is only what I remember of it. Look at my bones: they end at the neck. I was digging for ore at the mine in the swamp, south of here, when a warlock came up behind me. I know nothing after that.", "neutral");
    await player.say("Then I'll look for your skull there, and you can have your rest.", "neutral");
    quest.advance(player, Stage.told);
  });
  /** How they get to what is wrong, by one of several ways; false when they don't. The first one was recorded. */
  async function theyTalk(player: Player, ghost: Speaker): Promise<boolean> {
    const offended = async () => { await ghost.say("All these years, and the first one who hears me is one of those.", "neutral"); return false; };
    const answer = await player.choice(["Every word. What is the matter?", "No, not a word.", "So this amulet does work!"]);
    if (answer === 0) {
      await ghost.say("Every word? Years and years of moaning, and all that people ever do is run!", "neutral");
      await player.say("Yes, yes. I said so.", "angry");
      await player.say("So what keeps you up here?", "asking");
      await ghost.say("If I only knew. Everybody else down here sleeps.", "neutral");
    } else if (answer === 1) {
      await ghost.say("What a shame. For a moment I had hoped.", "neutral");
      await player.say("Yes, a real shame.", "neutral");
      await ghost.say("Wait. If you did not hear me, what was that an answer to?", "neutral");
      if ((await player.choice(["Nothing at all.", "All right, you caught me."])) === 0) return offended();
      await ghost.say("Ha! Then you can help me. I would like to stop being a ghost.", "neutral");
      if (!(await willing(player))) return offended();
      await ghost.say("I don't. It is not as if anybody had told me.", "neutral");
    } else {
      await ghost.say("Oh, so it is the amulet. Never mind, you hear me! Can you make me stop being a ghost?", "neutral");
      if (!(await willing(player))) return offended();
      await ghost.say("I don't. It is not as if anybody had told me.", "neutral");
    }
    await ghost.say("It may have to do with my head. I don't have one.", "neutral");
    return true;
  }
  const willing = async (player: Player) => (await player.choice(["I can try. Do you know why you are one?", "No! Stay away from me."])) === 0;
  game.onItemOnNpc(SKULL, GHOST, (player) => player.message("You hold it out, but the ghost's hands close on nothing. It has to go into the coffin."));

  /** CAPTURE_VERIFIED: it asks nothing. The live game takes the skull only as the quest ends; here it is gone at once, as from now on it is in the coffin. */
  async function putBack(player: Player) {
    if (!quest.at(player, Stage.told) || !player.backpack.has(SKULL)) return;
    quest.advance(player, Stage.skull);
    player.backpack.remove(SKULL, player.backpack.count(SKULL));
    player.message("You lay the skull where it belongs.");
    player.animate(PUT_IN);
    await farewell(player);
  }
  /** Who leaves during it is at the coffin at stage 4, and it comes again when they look into that or talk to the ghost [I]. */
  async function farewell(player: Player) {
    stayOpen(player.world);
    const seen = await player.tidyAfter(() => {
      ending.add(player);
      return ghostMovesOn(player, () => closeCoffin(player), () => quest.finish(player, { celebrates: false }));
    }, () => ending.delete(player));
    if (!seen) { await player.messageBox("The air grows cold, and then nothing happens. Perhaps the ghost has company already. Look into the coffin again in a while."); return; }
    achieve(player, OLD_BONES);
    celebrate(player, quest);
  }

  // --- the rocks, and what watches over the skull

  const warlocks = new WeakMap<Player, Npc>();
  const canTake = (player: Player) => quest.at(player, Stage.told) && !owns(player, SKULL);
  game.onLoc(ROCKS, "Search", (player) => player.message(quest.isGoing(player) && owns(player, SKULL) ? "You have the skull already." : "There is nothing there that you need."));
  // who walks off with the box open has the skull and meets no warlock, as recorded (T519 to T546); he comes when they go on from it [I]
  game.onLoc(ROCKS, "Search", { ask: quest, when: canTake, async run(player) {
    player.animate(PICK_UP);
    await player.delay(PICK_UP_TICKS);
    if (!canTake(player)) return;
    award(player, SKULL);
    await player.objectBox(SKULL, "You pull a muddy skull out from between the rocks.");
    player.message("<col=EB2F2F>The ground breaks open: a skeleton warlock!");
    rise(player);
  } });

  function rise(player: Player) {
    const { world } = player;
    if (warlocks.has(player)) return;
    const warlock = world.npcs.spawn({ id: WARLOCK, ...WARLOCK_STANDS, angle: 4096 }, player);
    warlocks.set(player, warlock);
    warlock.animate(Skeleton.rises);
    warlock.graphic(Skeleton.dust);
    world.combat.provoke(warlock, player);
    const go = () => {
      if (warlocks.get(player) !== warlock) return;
      if (warlock.dying || world.now - warlock.fought < LOOK_AGAIN) { world.after(LOOK_AGAIN, go); return; }
      sink(player);
    };
    world.after(WARLOCK_STAYS, go);
  }
  function sink(player: Player) {
    const warlock = warlocks.get(player);
    if (warlock) player.world.npcs.remove(warlock);
    warlocks.delete(player);
  }
  game.fighter(WARLOCK, { flinch: Skeleton.flinch, death: Skeleton.death, falls: Skeleton.falls, spell: SPELL, drops: [{ item: BONES }] });
  game.onNpcDeath((player, npc) => { if (warlocks.get(player) === npc) warlocks.delete(player); });
  game.onDeath(sink);
  game.onLeave(sink);

  // the rocks that can't be searched have no text in the data
  game.examine("loc", 142106, "A heap of rocks, good for beetles and not much else.");
}
