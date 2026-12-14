// Builds where all NPCs of the world stand (docs/formats/captures.md §4): one file for each source, so that any can be
// taken out again, in data/rs3/spawns, and those from the wiki in data/rs3/wiki under its licence.
//
// Sources, the best first; each adds only who the better ones don't have:
//   captures      the project owner's recordings of the live game (tools/spawns/captures.ts): nothing else counts on the tiles they saw
//   cache         file 2 of some map squares of the pinned cache: all the people there are on them
//   modern-areas  the list of ValthyronRS3/952 for the City of Um, Anachronia, Menaphos and the dig sites (tools/spawns/modernAreas.ts)
//   list          the owner's list of the whole world, an older build
//   virtue        VirtueRS3 data/npc-spawns.txt (MIT, build 865)
//   pins          the wiki's maps (tools/fetch-wiki-npc-pins.ts): creatures, and people where the others are out of date; they also tell which of the older lists is wrong
//
// Usage: node tools/build-spawns.ts [captureDir ...]   (default: ~/.rsprox/binary/RuneScape 3, or $RS3_CAPTURES)
// The two lists are not in the repository: .local/spawns/owner-list.json ($RS3_SPAWN_LIST; without it there is no list.json) and .local/spawns/modern-areas.txt.
// $RS3_SPAWNS_OUT is another folder than data/rs3 to write to.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PINNED_CACHE } from "../cache-service/src/pin.ts";
import { fromCaptures, pairs, tileKey } from "./spawns/captures.ts";
import { FORGOTTEN_PINS, readModernAreas } from "./spawns/modernAreas.ts";
import { cacheSpawns, faceOf, fights, fitsIn, hasFloor, isFree, isOnMap, isPassing, isPerson, isShop, nameOf, namesOf, roomFor, shellsOf, stays, typeOf, type Spawn } from "./spawns/npcs.ts";

const VIRTUE = process.env.RS3_VIRTUE ?? "upstream/VirtueRS3"; // another folder for a copy of the project without upstream/
const square = ({ x, y }: { x: number; y: number }) => `${x >> 6},${y >> 6}`;
const apart = (a: Spawn, b: Spawn) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const counts = new Map<string, number>();
/** Keeps count of what is left out, and why. */
const leave = (from: string, why: string) => { const key = `${from}: ${why}`; counts.set(key, (counts.get(key) ?? 0) + 1); return false; };
function read(file: string, what: string) {
  if (fs.existsSync(file)) return fs.readFileSync(file, "utf8");
  console.warn(`${file} is not there: the world is built without ${what}`);
  return undefined;
}

// --- who can't be right in a list of an older build

/** Ids that were given to somebody else since the older lists were made: cows and sheep that are spies and hares now, fishing spots that are people. */
const REUSED = new Set([309, 315, 317, 323, 324, 325, 326, 327, 328, 329, 330, 377, 378, 397, 1763, 1765, 1767, 3673, 5146, 5147, 5149, 5156, 5157, 5158, 5159, 5160, 5161, 5162, 5163, 5168, 5169, 5170, 7891, 12362, 12363, 12364, 12365, 12366, 12369, 12370, 12371, 14934, 14935, 14938, 16709, 16710, 17476, 17477, 17478, 17483]);
/** Shells that only ever turn into "Man" and mark something else. */
const MARKERS = new Set([5077, 5078]);
/** Where a private server put its bankers and shops, and maps of one event or of a group of its own: 2007 to 2015 and the Shadow Reef. */
const NOT_THE_WORLD = new Set(["64,91", "60,106", "68,92", "25,96", "32,69", "44,52", "40,87", "41,87", "41,88", "78,11", "85,141", "85,142", "86,141", "86,142"]);
/** The wiki draws Anachronia at tiles of its own, over the tutorial island. */
const isDrawnElsewhere = ({ x, y }: Spawn) => x >= 3640 && x < 4230 && y >= 4010 && y < 4490;

interface Pin extends Spawn { page: string; person: boolean }
const wiki = JSON.parse(read("data/rs3/wiki/npc-pins.json", "the wiki's pins") ?? `{"removed":[],"free":[],"quest":[],"event":[],"pins":[]}`) as { removed: number[]; free: number[]; quest: string[]; event: string[]; pins: { id: number; page: string; kind: string; at: [number, number, number][] }[] };
const removed = new Set(wiki.removed);
const pins: Pin[] = wiki.pins.flatMap(({ id, page, kind, at }) => at.map(([x, y, plane]) => ({ id, page, person: kind === "person", x, y, plane, walk: 0 }))).filter((p) => nameOf(p.id) && !REUSED.has(p.id) && !removed.has(p.id) && !isDrawnElsewhere(p));
const pinsOf = Map.groupBy(pins, (p) => nameOf(p.id)), pinned = new Set(pins.map(square));
/** Tiles to the nearest pin of that name, on any plane: the wiki often has the wrong one. */
const toPin = (s: Spawn) => (pinsOf.get(nameOf(s.id)) ?? []).reduce((least, p) => Math.min(least, apart(s, p)), Infinity);

/** The wiki has somebody of that name, but further than this from there: then they moved since. */
const MOVED = 64;
function isSound(from: string, s: Spawn, byHand = false) {
  if (!isOnMap(s)) return leave(from, "map square not in the cache");
  if (!typeOf(s.id)) return leave(from, "id not in the cache");
  if (!nameOf(s.id)) return leave(from, "no name");
  if (REUSED.has(s.id)) return leave(from, "id is somebody else's now");
  if (MARKERS.has(s.id)) return leave(from, "marker");
  if (isPassing(s.id)) return leave(from, "of an event, a pet or a disguise");
  if (removed.has(s.id)) return leave(from, "taken out of the game");
  if (NOT_THE_WORLD.has(square(s))) return leave(from, "private server's or an event's place");
  if (!fights(s.id) && (byHand || pinned.has(square(s))) && toPin(s) > MOVED && toPin(s) < Infinity) return leave(from, "lives elsewhere");
  if (!hasFloor(s)) return leave(from, "in the air");
  if (fitsIn(s)) return true;
  if (isPerson(s.id)) inWalls.push({ ...s, from });
  return leave(from, "in a wall");
}
/** People left out because they are in a wall; those whom two sources have there are told, as that may be wrong. */
const inWalls: (Spawn & { from: string })[] = [];

// --- the world, source by source

const DIRS = process.argv.length > 2 ? process.argv.slice(2) : [process.env.RS3_CAPTURES ?? path.join(os.homedir(), ".rsprox", "binary", "RuneScape 3")];
const { spawns: captured, seen, seenAtAll, onFree, still, ranges } = fromCaptures(DIRS);
if (!captured.length) {
  console.error(`no recordings in ${DIRS.join(", ")}: without them the world around Lumbridge would be an old one, so nothing is written. The files in data/rs3 are complete: only who records sessions of their own needs this tool (docs/formats/captures.md).`);
  process.exit(1);
}
const free = new Set(wiki.free);
/** Whether somebody exists on free worlds: was seen on one, or the wiki says so of them or of whom they turn into. Of anyone else a recording of a free world proves nothing. */
function isOnFree(id: number) {
  const { morph } = typeOf(id) ?? {};
  return onFree.has(id) || [id, ...morph ? [...morph.ids, morph.otherwise] : []].some((i) => free.has(i));
}
/** How far who walks goes from its spawn, where no recording and neither list says: in the recordings half of the creatures go 5 tiles or less, and half of the people 3. */
const CREATURES_GO = 5, PEOPLE_GO = 3;
/** Whether a recording shows that somebody is not there, or who is, in their place. People who walk can have been just out of view: the tailor of Varrock at 30 tiles. So can the creatures of the cache, which are the game's own: three of the spiders at Draynor Manor. */
function isProvenGone(s: Spawn, from: string) {
  const out = stays(s.id) ? 0 : isPerson(s.id) ? PEOPLE_GO : from === "cache" ? ranges.get(nameOf(s.id)) ?? CREATURES_GO : 0, inView = (tiles: ReadonlySet<string>) => [-out, out].every((dx) => [-out, out].every((dy) => tiles.has(tileKey({ ...s, x: s.x + dx, y: s.y + dy }))));
  return inView(seen) || (isOnFree(s.id) && inView(seenAtAll));
}
const world = new Map<string, Spawn[]>([["captures", captured]]);
const placed = () => [...world.values()].flat();

/** How far apart two can stand and be the same one. MEASURED on the same ids in two sources: 80 to 96% of them are that near. */
const reachOf = (id: number): number => (stays(id) ? 3 : fights(id) ? 12 : 8);
const isCaptured = new Set(captured);
/** Each with the same one of another source, which may be a plane off; but whom a recording shows is on that plane: nobody above them is the same one, while below it may be (the wiki often has a plane too low). */
function matches<A extends Spawn, B extends Spawn>(as: readonly A[], bs: readonly B[], reach = reachOf, anyPlane = false): [A, B][] {
  const named = Map.groupBy(bs, (b) => nameOf(b.id));
  return [...Map.groupBy(as, (a) => nameOf(a.id))].flatMap(([name, some]) => pairs(some, name ? named.get(name) ?? [] : [], (a, b) => {
    const planes = anyPlane ? 0 : Math.abs(a.plane - b.plane), tiles = apart(a, b);
    return planes <= 1 && !(isCaptured.has(b) && a.plane > b.plane) && tiles <= reach(a.id) ? tiles + planes / 2 : Infinity;
  }));
}
/** Those of a source that no better one has or rules out. */
function add(from: string, all: readonly Spawn[], isRuledOut: (s: Spawn) => string | undefined = () => undefined, reach = reachOf, anyPlane = false) {
  const open = all.filter((s) => { const why = isProvenGone(s, from) ? "a recording saw that place" : isRuledOut(s); return !why || leave(from, why); });
  // who stands where a recording saw that place is mostly the one it shows, or the next one of that name would be taken for that: two of the four trees of Draynor Manor
  const known = new Set(matches([...open, ...all.filter((s) => stays(s.id) && isProvenGone(s, from))], placed(), reach, anyPlane).filter(([s, o]) => from !== "cache" || s.plane === o.plane).map(([s]) => s)); // the cache's planes are the game's own
  const fresh = open.filter((s) => !known.has(s) || leave(from, "in a better source"));
  world.set(from, fresh);
  return fresh;
}
const distinct = <T extends Spawn>(all: readonly T[]) => [...new Map(all.map((s) => [`${s.id} ${tileKey(s)}`, s])).values()];

const inCache = cacheSpawns(), cacheSquares = new Set(inCache.map(square));
add("cache", inCache.filter((s) => typeOf(s.id)?.models || nameOf(s.id) || leave("cache", "no name")).map((s) => ({ ...s, face: faceOf(s.id) })));

const modern = readModernAreas(read(".local/spawns/modern-areas.txt", "the list of the City of Um, Anachronia, Menaphos and the dig sites") ?? "");
/** An area's map squares are those where the list has some; one alone on its square is a collector or an emissary out in the world. */
const modernSquares = new Set([...Map.groupBy(modern, square)].filter(([, { length }]) => length > 1).map(([at]) => at));
for (const { x, y, area } of modern) if (area !== "digsites") modernSquares.add(square({ x, y }));
add("modern-areas", modern.map(({ area, ...s }) => s).filter((s) => !isPassing(s.id) || leave("modern-areas", "of an event, a pet or a disguise")), undefined, () => 1);
const isTaken = (s: Spawn) => (cacheSquares.has(square(s)) ? "the cache has that square" : modernSquares.has(square(s)) ? "the list of modern areas has that square" : undefined);

interface Listed { npcId: number; direction?: string; canMove?: boolean; location: { x: number; y: number; z?: number } }
const ownerList = JSON.parse(read(process.env.RS3_SPAWN_LIST ?? ".local/spawns/owner-list.json", "the owner's list") ?? "[]") as Listed[];
const listed = distinct(ownerList.map(({ npcId: id, direction, canMove, location: { x, y, z = 0 } }) => ({ id, x, y, plane: z, walk: 0, face: faceOf(id) ?? direction?.toLowerCase().replace(/(north|south)(east|west)/, "$1-$2"), byHand: !!direction || canMove !== undefined })));
/** A camp of goebies that has moved since, and one who stands with the modern areas' collectors now. */
const MOVED_SINCE = new Set([21367, 21368, 21369, 21877, 21878, 1924]);
const virtue = distinct((read(`${VIRTUE}/data/npc-spawns.txt`, "VirtueRS3's list") ?? "").split(/\r?\n/).flatMap((line) => {
  const [id, plane, squareX, squareY, x, y] = /^(\d+)\s*-\s*(\d+),(\d+),(\d+),(\d+),(\d+)/.exec(line)?.slice(1).map(Number) ?? [];
  return id === undefined ? [] : [{ id, x: squareX * 64 + x, y: squareY * 64 + y, plane, walk: 0, face: faceOf(id) }];
}));
const fromList = listed.filter((s) => isSound("list", s, s.byHand)).map(({ byHand, ...s }): Spawn => s);
add("list", withoutCopies(byTurns("list", fromList, (s) => fights(s.id) && stays(s.id)), [...virtue, ...pins]), (s) => isTaken(s) ?? (MOVED_SINCE.has(s.id) ? "lives elsewhere" : undefined));
/** The wiki draws some places one or two planes too low, such as Prifddinas and the Heart of Gielinor: on map squares where most NPCs that a list has too are higher up there, all of its ground floor is. The Heart's squares are one area: some have few NPCs. */
const NEARBY = 8, SOME = 3, lifted = new Set<string>();
const areaOf = (s: Spawn) => (s.x >= 3072 && s.x < 3328 && s.y >= 6848 && s.y < 7104 ? "the Heart" : square(s));
const olderLists = [...inCache, ...listed, ...virtue], older = Map.groupBy(olderLists, square), listedIn = Map.groupBy(olderLists, areaOf);
/**
 * How many floors up those places are, for when there is no owner's list to see it from. CACHE_VERIFIED on 2026-12-14 for each of them: there is ground on that
 * floor under every pin, and within 4 tiles of the pins the map has at least 2.8 times as many locs on it as on the ground floor. Other squares are like that too
 * and may be missing here. UNRESOLVED.
 */
const FLOORS_UP: Record<string, number> = { "the Heart": 1, "26,85": 2 };
for (const at of ["16,9", "16,10", "17,9", "17,10", "18,10", "33,51", "33,52", "34,51", "34,52", "34,53", "35,52", "52,144", "53,144", "61,94", "61,95", "62,94", "62,95", "64,94", "64,95", "65,94", "65,95", "67,94", "68,94", "74,94"]) FLOORS_UP[at] = 1;
for (const [at, some] of Map.groupBy(pins.filter((p) => !p.plane), areaOf)) {
  if (!ownerList.length && FLOORS_UP[at]) { lifted.add(at); for (const p of some) p.plane = FLOORS_UP[at]; continue; }
  const found = matches(some, listedIn.get(at) ?? [], () => NEARBY, true), [up, those] = [...Map.groupBy(found, ([, { plane }]) => plane)].sort(([, a], [, b]) => b.length - a.length)[0] ?? [0, []];
  if (up && those.length >= SOME && those.length > found.length / 2) { lifted.add(at); for (const p of some) p.plane = up; }
}
/** Several kinds of creature on one tile are there by turns, as in the Heart of Gielinor: the first stands for them. */
function byTurns(from: string, all: readonly Spawn[], isOne: (s: Spawn) => boolean) {
  const first = new Map(all.filter(isOne).toReversed().map((s) => [tileKey(s), s]));
  return all.filter((s) => !isOne(s) || first.get(tileKey(s)) === s || leave(from, "another is on that tile"));
}
/** The wiki has an NPC of VirtueRS3 this far from there on a map square that it knows: it is gone. */
const GONE = 16;
add("virtue", virtue.filter((s) => isSound("virtue", s)), (s) => isTaken(s) ?? (pinned.has(square(s)) && toPin(s) > GONE && toPin(s) < Infinity ? "lives elsewhere" : hasMoved(s) ? "the list has their counter elsewhere" : undefined));
/** Whoever keeps a bank or a shop where the owner's list, or without one the wiki, has others of that name on the same map square, but not them: the Grand Exchange was built anew. */
function hasMoved(s: Spawn) {
  const newer = ownerList.length ? world.get("list")! : pins;
  return isShop(s.id) && newer.some((o) => nameOf(o.id) === nameOf(s.id) && square(o) === square(s)) && !matches([s], newer, () => NEARBY).length;
}

/** One person several times within a few steps, as in lists put together from several: as many as another source has there, if it has any. */
function withoutCopies(all: readonly Spawn[], others: readonly Spawn[]) {
  const CLOSE = 8, gone = new Set<Spawn>(), othersOf = Map.groupBy(others, (o) => o.id);
  for (const [id, some] of Map.groupBy(all.filter((s) => isPerson(s.id)), (s) => s.id)) for (const s of some) {
    const copies = some.filter((o) => !gone.has(o) && o.plane === s.plane && apart(o, s) <= CLOSE), there = new Set((othersOf.get(id) ?? []).filter((o) => apart(o, s) <= CLOSE).map((o) => `${o.x},${o.y}`)).size;
    if (!gone.has(s) && there) for (const copy of copies.slice(there)) { gone.add(copy); leave("list", "the same person again"); }
  }
  return all.filter((s) => !gone.has(s));
}

// who walks about stood somewhere when an older list was made: the wiki's pin is its own place
for (const [s, pin] of matches([...world.get("list")!, ...world.get("virtue")!].filter((s) => !stays(s.id)), distinct(pins), reachOf, true)) {
  if (s.id === pin.id && apart(s, pin) && isFree({ ...pin, plane: s.plane })) Object.assign(s, { x: pin.x, y: pin.y, note: "tile: wiki" });
}

// --- what only the wiki has

const EVENT = /event|christmas|hallowe|easter|follower/i;
/** Creatures that look like something else until one comes near. */
const DISGUISE = /^(rocks|boulder|mound|corpse|fungi|iron pickaxe|hole in the wall|berry|.* (shadow|jadinko))$/i;
/** A page about an NPC has its name, or the id is somebody else's now; that of a shop or of a place pins who sells there, which counts for who has no pin on a page of their own, or the same: Mandrith's own page is about an event too. */
const titles = new Set([...pinsOf.keys()].map((name) => name!.toLowerCase())), titleOf = (page: string) => page.replace(/ \(.*/, "").toLowerCase();
const isOwn = ({ id, page }: Pin) => namesOf(id).has(titleOf(page)), named = Map.groupBy(pins.filter(isOwn), (p) => p.id);
const isNamed = (p: Pin) => isOwn(p) || DISGUISE.test(nameOf(p.id) ?? "") || (isShop(p.id) && !titles.has(titleOf(p.page)) && (named.get(p.id)?.some((own) => tileKey(own) === tileKey(p)) ?? true));
const firstShown = (id: number) => { const { ids, otherwise } = typeOf(id)!.morph!; return ids[0] ?? otherwise; };
/** What to place for a pin: a shell where that decides who sees them; nothing where nobody can tell which. */
function placeOf({ id, person }: Pin) {
  const shells = shellsOf(id), open = shells.find((shell) => firstShown(shell) === id);
  if (!shells.length) return id;
  return person ? open ?? (shells.length === 1 ? shells[0] : undefined) : open !== undefined ? id : undefined;
}
/** The mainland and its islands, where the wiki's tiles are the game's. Other maps it draws at tiles of its own as it likes: right are those where an older list has the same NPCs, or whose pins miss the walls. */
const isMainland = ({ x, y }: Spawn) => x >= 2048 && x < 3904 && y >= 2560 && y < 4160;
const HIT = 16, SIDE = 64;
const isDrawnRight = new Map([...Map.groupBy(pins.filter((p) => isOnMap(p)), square)].map(([at, some]) => {
  const { x, y, plane } = some[0], tiles = Array.from({ length: SIDE * SIDE }, (_, i) => ({ x: (x & ~63) + (i >> 6), y: (y & ~63) + (i & 63), plane })), open = tiles.filter(isFree).length / tiles.length, hit = some.filter(isFree).length / some.length;
  return [at, isMainland(some[0]) || matches(some, older.get(at) ?? [], () => HIT, true).length > 0 || (open < 0.9 && hit >= (1 + open) / 2)];
}));
const usable = pins.filter((p) => {
  if (isDrawnRight.get(square(p)) === false) return leave("pins", "maybe not the game's tiles");
  if (EVENT.test(p.page)) return leave("pins", "an event's");
  if (!isNamed(p)) return leave("pins", "its id has another name");
  if (placeOf(p) === undefined) return leave("pins", "there for some only, unknown for whom");
  if (modernSquares.has(square(p)) && !FORGOTTEN_PINS.has(p.id)) return leave("pins", "the list of modern areas has that square");
  return isSound("pins", p);
});
const asSpawn = (p: Pin): Spawn => { const id = placeOf(p)!; return { id, x: p.x, y: p.y, plane: p.plane, walk: 0, face: faceOf(id) }; };
// creatures of which an older list has one further off are still the same: they walk far, and the wiki has them all
const isKnownThere = (p: Pin) => lifted.has(areaOf(p)) && listedIn.get(areaOf(p))?.some((o) => nameOf(o.id) === nameOf(p.id));
const creatures = usable.filter((p) => !p.person && (!isKnownThere(p) || leave("creatures", "a list has that kind there, a plane higher")));
add("creatures", byTurns("creatures", distinct(creatures.map(asSpawn)), () => true), undefined, (id) => 2 * reachOf(id), true);

/** Tiles within which two of one name are the same person. */
const NEAR = 24;
/** A map square whose older lists know less than this part of the people that the wiki has there is out of date, or nobody ever listed it. */
const UP_TO_DATE = 0.5;
const quest = new Set(wiki.quest), event = new Set(wiki.event);
/** Whose pages the wiki has neither under quests nor events, though they come and go: an actor and a ghost who are everywhere, festival guests at Burthorpe, pets and wisps that turn up, clothes on show for an anniversary. */
const COMES_AND_GOES = /^(stanley limelight|mysterious ghost|baby (raccoon|squirrel|gecko)|enriched .*|crux eqal knight|.* t-shirt|platinum .* armour|twilight pegasus|cosmic billy|moorrissey|dioscuri sentinel|sir yaktrick moore|soul reaver|ghul invoker|peter|owner fell down the hole.*)$/i;
const people = usable.filter((p) => p.person && isMainland(p) && !cacheSquares.has(square(p)) && !event.has(p.page) && !COMES_AND_GOES.test(nameOf(p.id)!));
const there = placed(), outdated = new Set([...Map.groupBy(people, square)].filter(([at, some]) => !modernSquares.has(at) && matches(some, there, reachOf, true).length < UP_TO_DATE * some.length).map(([at]) => at));
/** Who is there only for a quest can't be told from who lives there and has a part in one: those with a shop or a bank live there, also on squares that are up to date. */
const residents = [
  ...usable.filter((p) => p.person && modernSquares.has(square(p))),
  ...people.filter((p) => isShop(p.id) ? outdated.has(square(p)) || !matches([p], there, () => NEAR, true).length : outdated.has(square(p)) ? !quest.has(p.page) || leave("pins", "may be there for a quest only") : matches([p], there, () => NEAR, true).length || leave("pins", "nobody else has them on a square that is up to date")),
];
/** People of Goblin Diplomacy, whom the wiki has under that quest only: its pins of the two generals, and Grubfoot, for whom it has none, on a free tile of their hut [ours]. */
const GENERALS = [[4494, 2957, 3513], [4493, 2958, 3513], [4495, 2956, 3512]].map(([id, x, y]): Spawn => ({ id, x, y, plane: 0, walk: 0, face: faceOf(id) }));
add("residents", distinct([...residents.map(asSpawn), ...GENERALS]), undefined, reachOf, true);

/** Who has a name of their own stands once, also where two lists have them at two tiles or under two ids: the wiki knows few such places for the name, and one there. The better source's stays. */
const FEW = 3;
const nearby = (s: Spawn, all: readonly Spawn[]) => all.filter((o) => apart(o, s) <= NEAR);
for (const [name, some] of Map.groupBy(placed().filter((s) => isPerson(s.id)), (s) => nameOf(s.id))) {
  const places = distinct((pinsOf.get(name) ?? []).map((p) => ({ ...p, id: 0 })));
  if (!name || !places.length || places.length > FEW) continue;
  const kept: Spawn[] = [];
  for (const s of some) if (nearby(s, places).length !== 1 || !nearby(s, kept).length) kept.push(s);
  for (const [from, all] of world) if (from !== "captures" && from !== "cache") world.set(from, all.filter((s) => !some.includes(s) || kept.includes(s) || leave(from, "the same person again")));
}

// who walks needs room; the recordings and the cache have the game's own tiles
for (const [from, all] of world) if (from !== "captures" && from !== "cache") world.set(from, all.flatMap((s) => roomFor(s) ?? (leave(from, "no room to walk"), [])));

// --- writing them down

const virtueRanges = new Map((JSON.parse(read(`${VIRTUE}/repository/npc/NPCData.json`, "VirtueRS3's walk ranges") ?? "[]") as { npcID?: number; walkRange?: number }[]).map((e) => [e.npcID, e.walkRange]));
function walkOf(from: string, { id, walk }: Spawn) {
  const seenToGo = ranges.get(nameOf(id));
  if (from === "captures" && still.has(id)) return 0; // whatever others of that name do: the guards at the gates of Fort Forinthry stand, those on its walls walk
  // whom a shell shows may not be whom the player saw: the sergeants of the goblins at Lumbridge do march. One that nobody saw move, and that only shows who can't, stands: the sword at the portal to Um
  const { movement, morph } = typeOf(id)!, shown = morph ? [...morph.ids, morph.otherwise].filter((child) => child >= 0) : [];
  if (from === "captures" && !walk && shown.length && shown.every(stays)) return 0;
  if (from === "captures" && (movement === undefined || !stays(id))) return seenToGo ?? walk;
  if (stays(id)) return 0;
  return from === "modern-areas" ? walk : seenToGo ?? virtueRanges.get(id) ?? (fights(id) ? CREATURES_GO : PEOPLE_GO);
}

const WIKI = "RuneScape Wiki (https://runescape.wiki), CC BY-NC-SA 3.0, see NOTICE.txt";
/** The files, with who may be thanked for them; what one is made of can be more than one source here. */
const FILES: [file: string, from: string[], source: string][] = [
  ["spawns/captures.json", ["captures"], "the project owner's own recordings of the live game (docs/formats/captures.md); the note is the recording"],
  ["spawns/cache.json", ["cache"], `map squares of the pinned cache, build ${PINNED_CACHE.build.major}.${PINNED_CACHE.build.minor}`],
  ["spawns/list.json", ["list"], "a list of the live game that the project owner has from somebody else; its origin and licence are unknown (docs/SOURCES.md)"],
  ["spawns/virtue.json", ["virtue"], "VirtueRS3 data/npc-spawns.txt, MIT, see ../NOTICE-VirtueRS3.txt"],
  ["wiki/spawns-modern-areas.json", ["modern-areas"], `${WIKI}; its pins, put together in a list by ValthyronRS3/952 (https://github.com/ValthyronRS3/952)`],
  ["wiki/spawns-pins.json", ["creatures", "residents"], `${WIKI}; pins of its maps`],
];
const OUT = process.env.RS3_SPAWNS_OUT ?? "data/rs3";
for (const folder of ["spawns", "wiki"]) fs.mkdirSync(path.join(OUT, folder), { recursive: true });
for (const [file, from, source] of FILES) {
  if (file === "spawns/list.json" && !ownerList.length) continue;
  const rows = from.flatMap((name) => world.get(name)!.map((s) => ({ ...s, walk: walkOf(name, s) }))).sort((a, b) => a.plane - b.plane || (a.x >> 6) - (b.x >> 6) || (a.y >> 6) - (b.y >> 6) || a.y - b.y || a.x - b.x || a.id - b.id);
  const lines = rows.map(({ id, x, y, plane, walk, face = "south", note }) => JSON.stringify([id, x, y, plane, walk, face, nameOf(id) ?? "", ...note ? [note] : []]));
  fs.writeFileSync(path.join(OUT, file), `{\n"_source": ${JSON.stringify(source)},\n"columns": ["id", "x", "y", "plane", "walk", "face", "name", "note"],\n"spawns": [\n${lines.join(",\n")}\n]\n}\n`);
  console.log(`${file}: ${rows.length}`);
}
if (fs.existsSync(`${VIRTUE}/LICENSE`)) fs.copyFileSync(`${VIRTUE}/LICENSE`, path.join(OUT, "NOTICE-VirtueRS3.txt"));
console.log(`${placed().length} NPCs. Left out:\n${[...counts].sort().map(([why, n]) => `  ${why}: ${n}`).join("\n")}`);
const agreed = matches(inWalls.filter((s) => s.from === "list"), inWalls.filter((s) => s.from !== "list"));
if (agreed.length) console.log(`In a wall though two sources have them: ${agreed.map(([s]) => `${nameOf(s.id)} ${tileKey(s)}`).join("; ")}`);
