import { NO_CHILD } from "../../rs3-protocol/src/index.ts";

/** A component of the interface as people write it: "1473:5" is component 5 of interface group 1473. */
export type ComponentName = `${number}:${number}`;
export const component = (name: ComponentName) => {
  const [group, id] = name.split(":").map(Number);
  return (group << 16) | id;
};
export const groupOf = (component: number) => component >>> 16;
export const nameOf = (component: number): ComponentName => `${component >>> 16}:${component & 0xffff}`;

/** A click on the interface: `child` is the number of a script-made component in it, e.g. a slot, or null. */
export interface Click { component: ComponentName; child: number | null; item: number | null; option: number }
export const childOf = (child: number) => (child === NO_CHILD ? null : child);
