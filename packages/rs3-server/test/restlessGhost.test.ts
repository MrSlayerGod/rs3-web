// The Restless Ghost as a client plays it, with everything in it that can be lost, skipped or left in the middle.
import test from "node:test";
import assert from "node:assert/strict";
import { NO_CHILD, type GamePacket, type ServerPacket } from "../../rs3-protocol/src/index.ts";
import type { Tile } from "../src/actor.ts";
import { component } from "../src/components.ts";
import { of, options } from "./island.ts";
import { CHOICE, CHOICES, NEXT, playWorld, type Me } from "./playWorld.ts";

const AERECK = 456, GHOST = 457, URHNEY = 458, WARLOCK = 459, AMULET = 552, SKULL = 553, ANCIENT_BONES = 15410, LAMP = 41379, COFFIN = 89480, OPEN_COFFIN = 89483, ROCKS = 47713;
const ROCKS_STATE = 10791, WEARS_AMULET = 10792, SKULL_INSIDE = 10790, BONES_GIVEN = 10794, ACTIVE = 3260, QUEST_POINTS = 1297;
const CHURCH: Tile = { x: 3245, y: 3206, plane: 0 }, HUT: Tile = { x: 3206, y: 3150, plane: 0 }, GRAVES: Tile = { x: 3249, y: 3193, plane: 0 }, MINE: Tile = { x: 3235, y: 3145, plane: 0 };
const TOPIC = "Talk about 'The Restless Ghost'.", ACCEPT = "1500:410", DECLINE = "1500:407", SENT = "I am here for Father Aereck.", HAUNTED = "Something dead walks among his graves.", LOST = "Do you have another amulet for me?", TELL = "Every word. What is the matter?", OK = "847:22", PUT = "Put the skull in the coffin.";
const lumbridge = async () => { const played = await playWorld({ start: CHURCH, load: [HUT, GRAVES, MINE] }); return { ...played, quest: played.world.content.quests.get(27)! }; };

const ghostFor = (me: Me) => me.player.world.npcs.nearest(GHOST, me.player);
/** Puts a player in the middle of it, as if they had played it so far. */
function at(me: Me, stage: number, ...items: number[]) {
  const quest = me.player.world.content.quests.get(27)!;
  quest.start(me.player);
  if (stage > 1) quest.advance(me.player, stage);
  for (const item of items) me.player.backpack.add(item);
}
const openCoffin = async (me: Me) => { await me.go(GRAVES); if (!me.player.world.locs.find(OPEN_COFFIN, { x: 3250, y: 3192, plane: 0 })) await me.loc(COFFIN, "Open"); };
/** One click of whatever is open, always the first answer. */
async function click(me: Me) {
  const { screen } = me.player, box = Object.keys(NEXT).map(Number).find((group) => screen.isOpen(group));
  if (box || screen.isOpen(CHOICE)) await me.send({ type: "resume", component: component(box ? NEXT[box] : CHOICES[0]), child: NO_CHILD });
}
/** The film to its end, with a click on the ghost's page. */
const farewell = async (me: Me, tick: (n?: number) => Promise<void>) => { for (let i = 0; i < 5 && !me.player.scripts.running; i++) await tick(); for (let i = 0; i < 90 && me.player.scripts.running; i++) if (me.player.screen.isOpen(1184)) await click(me); else await tick(); await tick(); };

test("The Restless Ghost from the first word to the last bone", options, async () => {
  const { world, tick, quest, enter } = await lumbridge(), me = await enter("Ann"), { player } = me;
  await tick(); assert.equal(player.vars.bit(ROCKS_STATE), 0, "as recorded, the skull is seen from the start");
  await me.npc(AERECK); await me.talk(TOPIC, DECLINE);
  assert.ok(quest.isNew(player) && !player.vars.bit(ACTIVE), "declined");
  await me.npc(AERECK); await me.talk(TOPIC, ACCEPT);
  assert.deepEqual([quest.stage(player), player.vars.bit(ACTIVE), player.vars.get(6901)], [1, 11, 13 | (4 << 9)], "it stands out in the list, and the objective window follows it");

  await me.go(HUT);
  await me.npc(URHNEY); await me.talk(SENT, HAUNTED);
  assert.deepEqual([quest.stage(player), me.count(AMULET)], [2, 1]);

  await me.go(GRAVES);
  assert.equal(ghostFor(me), undefined, "no ghost while the coffin is shut");
  await me.loc(COFFIN, "Open");
  assert.ok(ghostFor(me));
  await me.npc(GHOST); await me.talk();
  assert.equal(quest.stage(player), 2, "not a word without the amulet on");
  await me.item(AMULET, "Wear");
  assert.deepEqual([player.worn.has(AMULET), player.vars.bit(WEARS_AMULET)], [true, 1]);
  await me.npc(GHOST); await me.talk(TELL); await tick();
  assert.deepEqual([quest.stage(player), player.vars.bit(ROCKS_STATE)], [3, 0]);

  await me.go(MINE);
  await me.loc(ROCKS, "Search");
  assert.deepEqual([quest.stage(player), me.count(SKULL), player.vars.bit(ROCKS_STATE)], [3, 1, 1]);
  assert.equal(world.npcs.nearest(WARLOCK, player), undefined, "not yet: the box is open");
  await me.talk();
  const warlock = world.npcs.nearest(WARLOCK, player)!;
  assert.equal(warlock.owner, player);
  for (let i = 0; i < 40 && player.lifePoints === player.maxLifePoints; i++) await tick();
  assert.ok(player.lifePoints < player.maxLifePoints, "it strikes first");

  await openCoffin(me);
  await me.onLoc(SKULL, OPEN_COFFIN, 1);
  await farewell(me, tick);
  assert.ok(quest.isDone(player));
  assert.deepEqual([me.count(SKULL), me.count(ANCIENT_BONES), me.count(LAMP), player.vars.get(QUEST_POINTS)], [0, 5, 1, 1]);
  assert.deepEqual([ROCKS_STATE, SKULL_INSIDE, BONES_GIVEN, ACTIVE].map((bit) => player.vars.bit(bit)), [2, 1, 1, 0]);
  assert.ok(player.screen.isOpen(1244));
  assert.equal(ghostFor(me), undefined, "gone for good");

  player.closeModals();
  await me.item(LAMP, "Rub");
  assert.equal(me.count(LAMP), 1, "it asks first");
  await me.send({ type: "resume", component: component(OK), child: NO_CHILD }); await me.talk();
  assert.deepEqual([player.skills.xpIn("prayer"), me.count(LAMP)], [125, 0]);
  for (let i = 0; i < 5; i++) await me.item(ANCIENT_BONES, "Bury");
  assert.deepEqual([player.skills.xpIn("prayer"), me.count(ANCIENT_BONES)], [1125, 0], "1,125 in all, as the wiki has it");

  assert.ok(world.locs.find(COFFIN, { x: 3250, y: 3192, plane: 0 }), "the lid is on again");
  await openCoffin(me); assert.equal(ghostFor(me), undefined);
  await me.loc(OPEN_COFFIN, "Search"); await me.talk();
  await me.go(CHURCH);
  await me.npc(AERECK); await me.talk("How are things here?");
  assert.deepEqual([me.count(ANCIENT_BONES), player.vars.get(QUEST_POINTS)], [0, 1]);
});

test("everyone in it has something else to say before, during and after", options, async () => {
  const { world, quest, enter, tick } = await lumbridge(), said: string[] = [];
  for (const [stage, worn] of [[0, false], [1, false], [2, true], [3, true], [4, true], [5, true]] as const) {
    const me = await enter(`Stage ${stage}`), { player } = me;
    if (stage) at(me, stage === 4 ? 3 : Math.min(stage, 3), ...(worn ? [AMULET] : []), ...(stage === 4 ? [SKULL] : []));
    if (stage === 5) quest.finish(player);
    player.closeModals(); await tick();
    const lines: string[] = [], hear = async (who: number, where: Tile, ...answers: string[]) => {
      await me.go(where); await me.npc(who);
      for (const answer of answers) { // up to the choice
        for (let i = 0; i < 5 && !player.screen.isOpen(CHOICE); i++) await click(me);
        const asked = of(me.news(), "script").filter((p) => p.id === 5589).at(-1)!.args.slice(2).map(String);
        assert.ok(asked.includes(answer), `stage ${stage}: ${answer} in ${asked.join("|")}`);
        await me.send({ type: "resume", component: component(CHOICES[asked.indexOf(answer)]), child: NO_CHILD });
      }
      for (let i = 0; i < 12 && Object.keys(NEXT).map(Number).some((group) => player.screen.isOpen(group)); i++) await click(me);
      lines.push(...of(me.news(), "if_text").filter((p) => [component("1184:10"), component("1191:10")].includes(p.component)).map((p) => p.text.replace(/<[^>]*>/g, " ")));
      player.interrupt(); player.closeModals(); await tick();
    };
    if (stage >= 1 && stage <= 4) await hear(AERECK, CHURCH, TOPIC); else await hear(AERECK, CHURCH, ...(stage ? ["How are things here?"] : [TOPIC]));
    await hear(URHNEY, HUT, ...(stage === 1 ? [SENT, HAUNTED] : stage >= 2 && stage <= 4 ? [TOPIC] : ["Why do you live in a swamp?"]));
    said.push(lines.join("\n"));
    if (stage) assert.ok(lines.every((line) => line.length < 260), "short pages");
    world.leave(me.session); await tick();
  }
  assert.equal(new Set(said).size, said.length);
});

test("nothing happens at the coffin and the rocks for who has no quest, and the open coffin closes again", options, async () => {
  const { world, quest, enter, tick } = await lumbridge(), me = await enter("Ann"), other = await enter("Bob"), { player } = me;
  await openCoffin(me);
  assert.ok(ghostFor(me), "everybody sees it");
  await me.npc(GHOST); await me.talk();
  await me.loc(OPEN_COFFIN, "Search"); await me.talk();
  at(other, 2); await tick();
  assert.ok(ghostFor(other), "who is on the quest sees it, whoever opened the coffin");
  player.backpack.add(SKULL);
  await me.onLoc(SKULL, OPEN_COFFIN); await me.talk();
  assert.ok(quest.isNew(player) && me.count(SKULL) === 1);
  await tick(330);
  assert.equal(ghostFor(other), undefined);
  assert.ok(world.locs.find(COFFIN, { x: 3250, y: 3192, plane: 0 }), "closed");
  await me.onLoc(SKULL, COFFIN);
  assert.equal(me.count(SKULL), 1);
  await me.go(MINE);
  await me.send({ type: "use_loc", id: ROCKS, x: 3235, y: 3146, level: 0, shape: 10, option: 0 }, 12);
  assert.equal(world.npcs.nearest(WARLOCK, player), undefined);
});

test("the ghost keeps its coffin open while somebody talks to it", options, async () => {
  const { enter, tick } = await lumbridge(), me = await enter("Ann");
  at(me, 2, AMULET); await openCoffin(me);
  await tick(80);
  await me.npc(GHOST); await tick(100);
  assert.ok(ghostFor(me), "still there");
  await tick(230);
  assert.ok(ghostFor(me), "longer than its coffin is open: nobody vanishes in the middle of a talk");
  me.player.interrupt(); await tick();
  assert.equal(ghostFor(me), undefined);
});

test("the amulet: lost and had again, also after the quest, but never two", options, async () => {
  const { quest, enter } = await lumbridge(), me = await enter("Ann"), { player } = me;
  at(me, 2); await me.go(HUT);
  await me.npc(URHNEY); await me.talk(LOST);
  assert.equal(me.count(AMULET), 1);
  // somebody else's, before he was asked: there is nothing to say about it yet
  const bob = await enter("Bob"); at(bob, 1, AMULET); await bob.go(HUT);
  await bob.npc(URHNEY);
  assert.deepEqual(await bob.talk(), [`${SENT}|Talk about something else.`]);
  await me.npc(URHNEY);
  assert.deepEqual(await me.talk(), [`${TOPIC}|Talk about something else.`], "no second one");
  player.interrupt(); player.backpack.remove(AMULET); player.bank.add(AMULET, 1);
  await me.npc(URHNEY);
  assert.ok(!(await me.talk()).join().includes(LOST), "he knows of the one in the bank");
  player.interrupt(); player.bank.remove(AMULET, 1);
  quest.finish(player); player.closeModals();
  await me.npc(URHNEY); await me.talk(LOST);
  assert.equal(me.count(AMULET), 1);
});

test("the skull: thrown away and found again, and a full backpack loses nothing", options, async () => {
  const { world, quest, enter, tick } = await lumbridge(), me = await enter("Ann"), { player } = me;
  at(me, 3); player.backpack.add(AMULET, 28);
  await me.go(MINE); await me.loc(ROCKS, "Search"); await me.talk();
  assert.deepEqual([quest.stage(player), me.count(SKULL), player.bank.count(SKULL)], [3, 0, 1]);
  assert.match(quest.plan.journal(player).map((l) => (typeof l === "string" ? l : l.text)).join(), /in my \*bank\*/);
  await me.loc(ROCKS, "Search");
  assert.deepEqual([me.count(SKULL), player.bank.count(SKULL)], [0, 1], "not another one");
  player.bank.remove(SKULL, 1); player.backpack.remove(AMULET, 5); await tick();
  assert.equal(player.vars.bit(ROCKS_STATE), 0, "they show it again as soon as it is lost");
  await me.loc(ROCKS, "Search"); await me.talk();
  assert.equal(me.count(SKULL), 1, "another one for who lost it");
  assert.equal(world.npcs.all.filter((n) => n.type === WARLOCK).length, 1, "one warlock at a time");
  // the reward with no room for it
  player.backpack.add(AMULET, 28);
  await openCoffin(me); await me.loc(OPEN_COFFIN, "Search"); await me.talk(PUT); await farewell(me, tick);
  const { backpack, bank } = player;
  assert.deepEqual([LAMP, ANCIENT_BONES].map((item) => backpack.count(item) + bank.count(item)), [1, 5]);
});

test("the warlock dies for good, sinks by itself, and goes with who leaves or falls", options, async () => {
  const { world, enter, leave, tick } = await lumbridge(), warlocks = () => world.npcs.all.filter((n) => n.type === WARLOCK).length;
  const meet = async (name: string) => { const me = await enter(name); at(me, 3); await me.go(MINE); await me.loc(ROCKS, "Search"); await me.talk(); assert.equal(warlocks(), 1); return me; };
  const ann = await meet("Ann");
  world.npcs.nearest(WARLOCK, ann.player)!.lifePoints = 1; ann.player.setLifePoints(1e6);
  world.combat.start(ann.player, world.npcs.nearest(WARLOCK, ann.player)!);
  for (let i = 0; i < 100 && warlocks(); i++) await tick();
  assert.equal(warlocks(), 0);
  await leave(ann.session);
  const bob = await meet("Bob");
  await leave(bob.session);
  assert.equal(warlocks(), 0, "left");
  const cat = await meet("Cat");
  world.combat.harm(cat.player, 1e6); await tick(8);
  assert.equal(warlocks(), 0, "fell");
  assert.equal(cat.count(SKULL), 1, "what one died with is the quest's");
  await leave(cat.session);
  const dan = await meet("Dan");
  await dan.go(CHURCH); await tick(260);
  assert.equal(warlocks(), 0, "ran away from it");
});

test("walking off or leaving at any page of the amulet, the ghost's story and the farewell loses nothing and gives nothing twice", options, async () => {
  const { world, quest, enter, leave, tick } = await lumbridge();
  const scenes = [
    { name: "amulet", stage: 1, items: [], begin: async (me: Me) => { await me.go(HUT); await me.npc(URHNEY); }, pages: 11, right: (me: Me) => (quest.stage(me.player) === 2 ? me.count(AMULET) === 1 : quest.stage(me.player) === 1 && me.count(AMULET) === 0) },
    { name: "skull", stage: 3, items: [], begin: async (me: Me) => { await me.go(MINE); await me.loc(ROCKS, "Search", me.player, 2); }, pages: 3, right: (me: Me) => quest.stage(me.player) === 3 && me.count(SKULL) <= 1 },
    { name: "farewell", stage: 3, items: [SKULL], begin: async (me: Me) => { await openCoffin(me); await me.onLoc(SKULL, OPEN_COFFIN, 1); }, pages: 54, right: (me: Me) => (quest.isDone(me.player) ? me.count(SKULL) === 0 && me.count(ANCIENT_BONES) === 5 && me.count(LAMP) === 1 : quest.stage(me.player) === 4 && me.count(SKULL) === 0 && me.player.vars.bit(SKULL_INSIDE) === 1 && !me.player.instance && me.player.near({ x: 3249, y: 3193, plane: 0 }, 2)) },
  ];
  for (const { name, stage, items, begin, pages, right } of scenes) for (let page = 0; page < pages; page += name === "farewell" ? 3 : 1) for (const how of ["walk", "leave"]) {
    const who = `${name} ${page} ${how}`, me = await enter(who);
    at(me, stage, ...items);
    await begin(me);
    for (let i = 0; i < page; i++) { await click(me); await tick(); }
    if (how === "walk") await me.send({ type: "walk", x: me.player.x - 1, y: me.player.y } as GamePacket, 3); else await leave(me.session);
    const back = how === "walk" ? me : await enter(who);
    if (name === "farewell") await farewell(back, tick); // nobody walks off in a cutscene
    assert.ok(right(back), `${who}: stage ${quest.stage(back.player)}`);
    assert.ok(!back.player.locked, who);
    await leave(back.session);
  }
  assert.equal(world.online.length, 0);
});

/** What a player saw in the film, each with the ticks since the skull went in. */
const seen = (p: ServerPacket): string[] => {
  switch (p.type) {
    case "varcs": return p.numbers.filter((v) => v.id === 3694).map((v) => `fade ${v.value}`);
    case "place": return [`at ${p.x % 8192},${p.y}`];
    case "cutscene_camera": return [`camera ${(p.place.from.x / 512) % 8192},${p.place.from.y / 512} ${p.place.from.height} to ${(p.target.from.x / 512) % 8192},${p.target.from.y / 512} ${p.target.from.height}`];
    case "projectile": return p.id === 668 ? [`flies ${(p.fromX - 1) / 2 % 8192},${(p.fromY - 1) / 2} to ${(p.toX - 1) / 2 % 8192},${(p.toY - 1) / 2} until ${p.end}`] : [];
    case "sound": return p.at.length ? [] : [`sound ${p.id}`];
    case "animate": return [832, 4018, 20643].includes(p.animation) ? [`moves ${p.animation}`] : [];
    case "music": return p.jingle ? [`jingle ${p.id}`] : [];
    case "if_open": return [1184, 1244, 512].includes(p.group) ? [`opens ${p.group}`] : [];
    default: return [];
  }
};
test("the film goes tick by tick as recorded, for nobody else", options, async () => {
  const { world, quest, enter, tick } = await lumbridge(), me = await enter("Ann"), other = await enter("Bob"), { player } = me;
  await other.go(GRAVES); at(me, 3, SKULL); await openCoffin(me);
  for (let i = 0; i < 4; i++) await tick();
  me.news(); other.news();
  await me.onLoc(SKULL, OPEN_COFFIN, 0);
  for (let i = 0; i < 9 && !quest.at(player, 4); i++) await tick();
  const log: string[] = [], T = 554, start = world.now, note = () => { for (const what of me.news().flatMap(seen)) log.push(`${T + world.now - start} ${what}`); };
  note();
  assert.equal(me.count(SKULL), 0);
  while (world.now < start + 64) {
    if (world.now - start === 21) await me.send({ type: "resume", component: component(NEXT[1184]), child: NO_CHILD }); else await tick();
    note();
    const now = T + world.now - start;
    if (now > 557 && now < 594) assert.ok(player.instance && !player.sees(other.player), `${now}`);
    if (now === 594) assert.deepEqual([player.x, player.y, player.instance], [3249, 3193, null]);
    if (now === 594 || now === 595) assert.equal(!!world.locs.find(COFFIN, { x: 3250, y: 3192, plane: 0 }), now === 595, `lid at ${now}`);
    if (now === 600 || now === 601) assert.equal(quest.isDone(player), now === 601);
  }
  assert.deepEqual(log, [
    "554 moves 832", "554 sound 31725", "554 fade -7", "557 at 3248,3192",
    "560 camera 3254.5,3193.5 4224 to 3249.5,3193.5 1160", "565 fade 3", "570 opens 1184",
    "576 moves 4018", "576 sound 26562", "577 flies 3248,3194 to 3248,3164 until 640", "577 moves 20643",
    "580 fade -3", "583 at 3247,3153", "583 camera 3247.5,3153.5 3320 to 3200.5,3136.5 -7280", "583 fade 3",
    "586 flies 3247,3153 to 3210,3136 until 592", "591 fade -3", "594 at 3249,3193", "602 fade 3",
    "605 fade 0", "605 jingle 8695", "605 jingle 21096", "605 sound 3550", "605 opens 1244", "606 sound 48145", "606 opens 512", "614 sound 48145", "614 opens 512",
  ], log.join("\n"));
  assert.ok(!other.news().flatMap(seen).some((what) => /^(camera|fade|flies)/.test(what)));
});

test("a save from when stage 4 was the skull found goes on at 3, and one from the middle of the film stays at 4", options, async () => {
  const { world, quest, enter, leave, tick } = await lumbridge();
  // as they were written then: with the skull, and with the rocks showing it again to who had lost it
  for (const [name, items, rocks, stage] of [["Has it", [AMULET, SKULL], 1, 3], ["Lost it", [AMULET], 0, 3], ["In the coffin", [AMULET], 1, 4]] as const) {
    const me = await enter(name); at(me, 4, ...items); await me.go(GRAVES);
    me.player.vars.setBit(ROCKS_STATE, rocks);
    await leave(me.session);
    const back = await enter(name);
    assert.deepEqual([quest.stage(back.player), back.count(SKULL), back.player.vars.bit(ROCKS_STATE)], [stage, items.length - 1, rocks], name);
    if (name === "Lost it") { await back.go(MINE); await back.loc(ROCKS, "Search"); assert.equal(back.count(SKULL), 1); await back.talk(); await leave(back.session); continue; }
    await openCoffin(back); await tick(2);
    if (stage === 4) { assert.ok(ghostFor(back)); await back.loc(OPEN_COFFIN, "Search"); } else await back.onLoc(SKULL, OPEN_COFFIN);
    await farewell(back, tick);
    assert.ok(quest.isDone(back.player) && back.count(ANCIENT_BONES) === 5, name);
    await leave(back.session);
  }
  assert.equal(world.npcs.all.filter((n) => n.type === WARLOCK).length, 0);
});

test("walking off with the box of the skull open: the skull is theirs, and no warlock comes, then or later", options, async () => {
  const { world, enter, tick } = await lumbridge(), me = await enter("Ann"), warlock = () => world.npcs.all.some((n) => n.type === WARLOCK);
  at(me, 3); await me.go(MINE); await me.loc(ROCKS, "Search");
  assert.ok(me.player.screen.isOpen(1189));
  await me.send({ type: "walk", x: me.player.x, y: me.player.y + 3 } as GamePacket, 30);
  assert.deepEqual([me.count(SKULL), warlock(), me.player.screen.isOpen(1189)], [1, false, false]);
  await me.loc(ROCKS, "Search"); await me.talk(); await tick(10);
  assert.deepEqual([me.count(SKULL), warlock()], [1, false], "they have it already");
});

test("the coffin: four ticks for the lid, the ghost flies out, and it stays open for who is still busy when another one's film ends", options, async () => {
  const { world, enter, tick } = await lumbridge(), me = await enter("Ann"), other = await enter("Bob"), AT = { x: 3250, y: 3192, plane: 0 };
  at(me, 3, SKULL); at(other, 2, AMULET);
  await me.go(GRAVES); await other.go(GRAVES); other.news();
  await me.loc(COFFIN, "Open", me.player, 0);
  let begun = 0, open = 0, ghost = 0;
  for (let i = 0; i < 20; i++) {
    await tick();
    if (me.news().some((p) => p.type === "animate_loc" && p.animation === 22739)) begun = world.now;
    if (!open && world.locs.find(OPEN_COFFIN, AT)) { open = world.now; assert.ok(of(other.news(), "projectile").some((p) => p.id === 668 && p.start === 28 && p.end === 56)); }
    if (!ghost && me.player.world.view(me.player).sees(ghostFor(me)!)) ghost = world.now;
  }
  assert.deepEqual([open - begun, ghost - begun], [4, 5]);
  await other.item(AMULET, "Wear"); await other.npc(GHOST);
  await me.onLoc(SKULL, OPEN_COFFIN, 1); await farewell(me, tick);
  assert.ok(world.locs.find(OPEN_COFFIN, AT) && ghostFor(other) && other.player.scripts.running, "Bob still talks to it");
});

test("no copy of the graveyard left: they are told, and can do it later", options, async () => {
  const { world, quest, enter, tick } = await lumbridge(), me = await enter("Ann"), others = [];
  for (const name of ["Bob", "Cat", "Dan"]) { const p = (await enter(name)).player; others.push(p); assert.ok(world.instances.enter(p, GRAVES, GRAVES)); }
  at(me, 3, SKULL); await openCoffin(me); await me.onLoc(SKULL, OPEN_COFFIN, 8);
  assert.ok(me.player.screen.isOpen(1186) && !me.player.screen.isOpen(89) && !me.player.locked);
  assert.equal(quest.stage(me.player), 4);
  await me.talk(); world.teleport(others[0], GRAVES); await tick(2);
  await me.npc(GHOST); await farewell(me, tick);
  assert.ok(quest.isDone(me.player));
});

test("every way to talk with the ghost leads to the skull, or to a ghost that can be asked again", options, async () => {
  const { quest, enter } = await lumbridge(), NO = "No, not a word.", WORKS = "So this amulet does work!", CAUGHT = "All right, you caught me.", HELP = "I can try. Do you know why you are one?";
  for (const [i, [stage, ...answers]] of ([[3, TELL], [3, NO, CAUGHT, HELP], [3, WORKS, HELP], [2, NO, "Nothing at all."], [2, WORKS, "No! Stay away from me."], [2, NO, CAUGHT, "No! Stay away from me."]] as const).entries()) {
    const me = await enter(`Way ${i}`); at(me, 2, AMULET); await me.item(AMULET, "Wear"); await openCoffin(me);
    await me.npc(GHOST); await me.talk(...answers); me.heard();
    assert.equal(quest.stage(me.player), stage, answers.join());
  }
});
