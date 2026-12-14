import type { Player } from "./player.ts";

/**
 * One of several things that can happen with the same NPC, loc or item. Any number of files may each have theirs
 * (docs/CONTENT.md, "Several files, one NPC"); a plain function in its place is what happens when none of them applies.
 */
export interface Part<F> {
  /** whether it applies to this player now, asked at the moment it matters; always without it */
  when?(player: Player): boolean;
  /** what the player picks it by when there are several; a quest gives the game's own "Talk about ...". Nobody is asked when only one applies. */
  ask: string | { readonly topic: string };
  /** comes before the others, and by itself when it is the only one that does */
  first?: boolean;
  run: F;
}
type Act = (player: Player, ...about: unknown[]) => unknown;

/** As many answers as the dialogue has room for. UNRESOLVED: the words beside the quests' own; these are ours, the live menu was not recorded. */
const ROOM = 5;
const MORE = "Something else...", NOTHING = "Never mind.", GOODBYE = "Goodbye.", OTHER = "Talk about something else.";
const labelOf = ({ ask }: Part<unknown>) => (typeof ask === "object" ? ask.topic : ask);

/** Those of them whose `when` says so of this player, or that have none. */
export const applying = <T extends { when?(player: Player): boolean }>(parts: readonly T[] | undefined, player: Player) => (parts ?? []).filter((p) => p.when?.(player) ?? true);

/**
 * What happens of the parts that apply now, in the order they were written; of those with the same `ask`, which are one
 * file's, the first. One thing to do is done at once; of several the player picks one. In a talk the NPC greets first, and
 * the player can always leave it or go on to the ordinary talk, unless a part comes `first`.
 */
export function together(parts: readonly Part<Act>[], talk?: { greet?: Act; ordinary?: Act }): Act {
  const urgent = parts.filter((p) => p.first), offered = (urgent.length ? urgent : parts).filter((p, i, all) => all.findIndex((o) => o.ask === p.ask) === i);
  if (offered.length === 1 && (urgent.length || !talk)) return offered[0].run;
  return async (player, ...about) => {
    if (!urgent.length) await talk?.greet?.(player, ...about);
    const picked = await pick(player, offered, !talk ? NOTHING : talk.ordinary ? OTHER : GOODBYE);
    await (picked ? picked.run : talk?.ordinary)?.(player, ...about);
  };
}

/** Lets the player pick one, or none; what there is no room for comes after "Something else...". */
async function pick(player: Player, parts: readonly Part<Act>[], none: string): Promise<Part<Act> | undefined> {
  for (let from = 0; ; ) {
    const all = parts.length - from < ROOM, shown = parts.slice(from, all ? undefined : from + ROOM - 1);
    const answer = await player.choice([...shown.map(labelOf), all ? none : MORE]);
    if (answer < shown.length) return shown[answer];
    if (all) return undefined;
    from += shown.length;
  }
}
