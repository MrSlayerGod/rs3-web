// What a client sends, for tests.
import { NO_CHILD } from "../../rs3-protocol/src/index.ts";
import type { GamePacket } from "../../rs3-protocol/src/index.ts";

export const walk = (x: number, y: number): GamePacket => ({ type: "walk", x, y });
export const press = (component: number): GamePacket => ({ type: "if_button", component, child: NO_CHILD, item: -1, option: 1 });
export const say = (text: string): GamePacket => ({ type: "chat", text });
