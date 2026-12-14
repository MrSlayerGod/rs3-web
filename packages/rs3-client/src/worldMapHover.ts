import type { Hud } from "../../rs3-ui/src/hud/hud.ts";
import type { DrawnMapIcon, WorldMapPictures } from "./worldMap.ts";

const MAP_GROUP = 1422, MAP = MAP_GROUP << 16;
const ANCHOR = MAP | 4; // mapelement_mouseover_layer, used by script 7590
const SHOW = 7590, CLOSE = 8808, HIDDEN = 14112;

/** The layer for what the mouse does on the map, unless something of the map's window is over it at this point: that lets no mouse through. */
export function mapLayerAt({ pointer }: Hud, x: number, y: number) { return pointer.at(x, y).path.find(({ uid }) => uid === ANCHOR); }

/** Supplies the invisible hover anchor that the map's own tooltip scripts use. */
export class WorldMapHover {
  private readonly hud: Hud;
  private readonly pictures: Pick<WorldMapPictures, "iconAt">;
  private hover?: { id: string; uid: number };

  constructor(hud: Hud, pictures: Pick<WorldMapPictures, "iconAt">) { this.hud = hud; this.pictures = pictures; }

  update(choosing: boolean) {
    const { hud } = this, { pointer, worldMap } = hud;
    if (hud.isBusy) return;
    if (!hud.holder(MAP_GROUP)) { this.clear(); return; }
    const { x, y } = pointer.mouse;
    const hit = choosing || pointer.isDown || worldMap.elementsDisabled || hud.vars.getBit(HIDDEN) ? undefined : this.pictures.iconAt(worldMap, x, y);
    if (!hit) { this.clear(); return; }
    const parent = mapLayerAt(hud, x, y);
    if (!parent) { this.clear(); return; }
    const { box, element } = hit;
    const id = `${worldMap.id},${element},${box.x},${box.y},${box.width},${box.height}`;
    if (id !== this.hover?.id || !hud.components.exists(this.hover.uid)) {
      this.clear();
      this.hover = { id, uid: this.anchor(hit, parent.box) };
    }
    hud.run(SHOW, [element], this.hover.uid);
  }

  private anchor({ box }: DrawnMapIcon, parent: { x: number; y: number }) {
    const { components } = this.hud, uid = components.create(ANCHOR, 5, 0);
    components.edit(uid, { x: box.x - parent.x, y: box.y - parent.y, width: box.width, height: box.height });
    return uid;
  }

  private clear() {
    if (!this.hover) return;
    if (this.hud.holder(MAP_GROUP) && this.hud.components.exists(this.hover.uid)) this.hud.components.remove(this.hover.uid);
    this.hover = undefined;
    this.hud.run(CLOSE);
  }
}
