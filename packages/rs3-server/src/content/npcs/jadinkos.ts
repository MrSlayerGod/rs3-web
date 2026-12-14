import type { Content } from "../../content.ts";

/** Which jadinkos a player's base camp on Anachronia draws: varps ecosystem_temp_1 to 4, of which each place of a jadinko looks at some bits. DERIVED: with these the cache shows at each place the one that the wiki's map has there. */
const ECOSYSTEM = { 3124: 1, 3125: 17, 3126: 17, 3127: 17 };

export default function jadinkos(game: Content) { game.onEnter(({ vars }) => vars.setAll(ECOSYSTEM)); }
