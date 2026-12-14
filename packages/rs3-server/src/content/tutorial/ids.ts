/** Everything on the island that has an id, by what it is. */
export const Item = {
  net: 303, rawShrimp: 42298, shrimp: 315, hatchet: 1351, logs: 42297, tinderbox: 590,
  water: 42302, flour: 42300, emptyBucket: 42303, emptyPot: 42301, dough: 2307, bread: 2309,
  pickaxe: 1265, tin: 438, copper: 436, bar: 2349, hammer: 2347, unfinished: 47068, dagger: 1205,
  bow: 841, arrows: 882, coins: 995, staff: 1379, airRune: 556, bucket: 1925, pot: 1931,
} as const;

export const Person = {
  guide: 25273, survival: 25274, chef: 25275, quests: 25276, miner: 25277, combat: 25278, finance: 25279, prayer: 25280, magic: 25281,
  rat: 25282, chicken: 25283, banker: 25284, fishingSpot: 25285, ironman: 31407, dragon: 33010, adventureGuide: 15648,
} as const;

export const Thing = {
  guideDoor: 110897, chefDoor: 110898, financeDoor: 110899, prayerDoor: 110900, openDoor: 110901,
  survivalGate: [110907, 110908], openSurvivalGate: [110909, 110910], mineGate: [110911, 110912], openMineGate: [110913, 110914],
  trees: [110926, 110927, 110928, 110929, 110930, 110931, 110932, 110933], fire: 110942, range: 110944,
  caveEntrance: 110945, mineLadder: 110947, caveExit: 110948,
  smallTin: 141390, largeTin: 141391, otherTin: 141389, smallCopper: 141392, otherCopper: 141393, largeCopper: 141394,
  furnace: 110954, forge: 141395, anvil: 141396, bankBooth: 110956, altar: 110959,
} as const;
