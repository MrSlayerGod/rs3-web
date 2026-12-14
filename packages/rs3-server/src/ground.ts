import type { PlacedLoc, WalkMap } from "../../rs3-collision/src/walkMap.ts";
import { menuOptions } from "../../rs3-formats/src/configParts.ts";
import type { LocType } from "../../rs3-formats/src/locType.ts";

/** The map the game runs on. */
export interface Ground {
  readonly map: WalkMap;
  /** Called every tick for every player: have the map around this tile ready soon. */
  loadAround(x: number, y: number): unknown;
  /** Whether the map at a tile is loaded, or known not to exist. */
  ready(x: number, y: number): boolean;
  config(locId: number): LocType | undefined;
  /** Configs of locs that content puts on the map, so that they block the way like those that are there. */
  loadConfigs?(ids: readonly number[]): Promise<void>;
}

/** Locs taken away and put down. */
export interface LocChange { removed: PlacedLoc[]; added: PlacedLoc[] }

/** The five menu options of a loc config, "" where there is none. */
export const optionsOf = (config: LocType | undefined) => menuOptions(config?.options).map((option) => option ?? "");

export const hasOption = (config: LocType | undefined, option: RegExp) => optionsOf(config).some((o) => option.test(o));
