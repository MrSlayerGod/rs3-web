import type { Content } from "../../content.ts";
import { geodes } from "./geodes.ts";
import { metalBank } from "./metalBank.ts";
import { mining } from "./mining.ts";
import { oreBoxes } from "./oreBox.ts";
import { smelting } from "./smelting.ts";
import { smithing } from "./smithing.ts";
import { stations } from "./stations.ts";

/** From the rock to the armour. */
export function metal(game: Content) { for (const part of [mining, geodes, oreBoxes, metalBank, stations, smelting, smithing]) part(game); }
