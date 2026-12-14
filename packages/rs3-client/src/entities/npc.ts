import { shownId, type GameVars } from "../../../rs3-formats/src/morph.ts";
import { npcMenuOptions, type NpcType } from "../../../rs3-formats/src/npcType.ts";
import { EXAMINE } from "../../../rs3-protocol/src/index.ts";
import { Being } from "./being.ts";
import type { Configs } from "./configs.ts";

export class Npc extends Being {
  readonly id: number;
  /** the type it was turned into, or -1 */
  becomes = -1;
  type: NpcType | null = null;
  /** another name than its own, or "" */
  calledName = "";
  /** options that are taken away, a bit for each */
  disabled = 0;
  private readonly configs: Configs;
  private readonly vars: GameVars;

  constructor(index: number, id: number, x: number, y: number, plane: number, tickMs: number, configs: Configs, vars: GameVars) {
    super({ npc: true, index }, x, y, plane, tickMs, configs);
    this.id = id; this.configs = configs; this.vars = vars;
  }

  get name() { return this.calledName || (this.type?.name && this.type.name !== "null" ? this.type.name : ""); }
  get combatLevel() { return this.type?.combat ?? 0; }
  get options(): (string | null)[] { return this.type ? npcMenuOptions(this.type).map((option, i) => (this.can(i) ? option : null)) : []; }
  get examinable() { return this.name !== "" && this.can(EXAMINE); }
  private can(option: number) { return (this.disabled & (1 << option)) === 0; }

  protected refresh() {
    let id = this.becomes >= 0 ? this.becomes : this.id, type = this.configs.npcs.get(id);
    if (type?.morph) { id = shownId(type.morph, this.vars); type = this.configs.npcs.get(id); }
    if (type === undefined) return undefined; // not here yet: it stays as it was
    this.type = type;
    this.size = type?.size ?? 1;
    this.model = type ? `npc:${id}` : undefined;
    const stance = this.stance >= 0 ? this.stance : type?.bas ?? -1;
    return this.configs.stances.get(stance);
  }
}
