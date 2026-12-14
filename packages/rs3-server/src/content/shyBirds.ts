import type { PlacedLoc } from "../../../rs3-collision/src/walkMap.ts";
import type { Content } from "../content.ts";

interface Kind { ids: readonly number[]; flyOff: number; /** someone within so many tiles scares it, diagonally too */ near: number; /** in ticks: how long one sees it fly, and the least and most until it is back */ flight: number; back: readonly [number, number] }
/** The birds of the map files that fly off when someone comes near. Rule, evidence and what is not known: docs/mechanics/birds.md. */
const KINDS: readonly Kind[] = [
  { ids: [89475, 89476, 89477], flyOff: 23470, near: 3, flight: 4, back: [500, 500] }, // crows [C]; 500 [I]: it is more than 340 and at most 560
  { ids: [141359], flyOff: 36186, near: 2, flight: 3, back: [118, 141] }, // seagulls [C]; 141358 stays on the ground
];

export function shyBirds(game: Content) {
  game.onStart((world) => {
    /** in the air or gone; one that has just landed stays in here for a tick, as in the recordings */
    const away = new Set<PlacedLoc>();
    const look = () => {
      world.after(1, look);
      for (const { ids, flyOff, near, flight, back: [least, most] } of KINDS) {
        // before anyone moves: they see who was near at the end of the tick before, however they got there
        const birds = [...new Set(world.online.flatMap(({ x, y, plane }) => world.ground.map.near(x, y, plane, near)))].filter((loc) => ids.includes(loc.id) && !away.has(loc));
        if (!birds.length) continue;
        for (const bird of birds) { away.add(bird); world.locs.animate(bird, flyOff); }
        world.after(flight, () => world.locs.change({ removed: birds, added: [] }));
        const waits = birds.map(() => least + Math.floor(world.random() * (most - least + 1)));
        for (const wait of new Set(waits)) world.after(flight + wait, () => {
          const landed = birds.filter((_, i) => waits[i] === wait);
          world.locs.change({ removed: [], added: landed });
          world.after(1, () => { for (const bird of landed) away.delete(bird); });
        });
      }
    };
    world.after(1, look);
  });
}
