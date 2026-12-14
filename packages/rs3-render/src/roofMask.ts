import * as THREE from "three";

/** Tiles of the mask each way; a tile's place in it is its coordinate modulo this, farther off than it reaches is fog. */
const TILES = 256;
const FADE_MS = 200;
const at = (x: number, y: number) => ((Math.floor(y) & (TILES - 1)) * TILES + (Math.floor(x) & (TILES - 1))) * 2;

/**
 * Which buildings are open, so that one sees the player inside or behind them (docs/formats/locs.md §8). A picture with a pixel per tile
 * holds the highest floor that is drawn there and how far gone the ones above are; the materials of those floors leave
 * out what it says (`roofGlsl`).
 */
export class RoofMask {
  private readonly pixels = new Uint8Array(TILES * TILES * 2);
  private readonly texture = new THREE.DataTexture(this.pixels, TILES, TILES, THREE.RGFormat);
  readonly uniforms = { uRoofs: { value: this.texture } };
  private open = new Set<number>();
  private moving = new Set<number>();

  constructor() { this.texture.needsUpdate = true; }

  /** The tiles that show nothing above floor `plane`. */
  set(tiles: { x: number; y: number }[], plane: number) {
    const open = new Set(tiles.map(({ x, y }) => at(x, y)));
    for (const i of [...open, ...this.open]) this.moving.add(i);
    for (const i of open) this.pixels[i] = plane;
    this.open = open;
  }

  update(passedMs: number) {
    if (!this.moving.size) return;
    const step = Math.ceil((passedMs / FADE_MS) * 255);
    for (const i of this.moving) {
      const open = this.open.has(i), gone = this.pixels[i + 1];
      this.pixels[i + 1] = open ? Math.min(255, gone + step) : Math.max(0, gone - step);
      if (this.pixels[i + 1] === (open ? 255 : 0)) this.moving.delete(i);
    }
    this.texture.needsUpdate = true;
  }

  /** Whether something of floor `level` is out of sight on a tile. */
  hides(x: number, y: number, level: number) { const i = at(x, y); return this.pixels[i + 1] > 127 && level > this.pixels[i]; }

  /** What a material of floor `level` needs for `roofGlsl`; the ground floor is always there. */
  of(level: number) { return level ? { defines: { UPPER: 1 }, uniforms: { ...this.uniforms, uLevel: { value: level } } } : { defines: {}, uniforms: {} }; }

  dispose() { this.texture.dispose(); }
}

/**
 * `cutRoof(world, home)` leaves the pixel out when its floor is open there or on the tile the loc stands on (0 = no loc):
 * things on a wall reach past the tiles of the building. While it fades, by the client's noise pattern.
 */
export const roofGlsl = /* glsl */ `
  #ifdef UPPER
  uniform sampler2D uRoofs;
  uniform float uLevel;
  #endif
  #ifdef UPPER
  float goneAt(vec2 tile) {
    vec2 roof = texelFetch(uRoofs, ivec2(floor(tile)) & ${TILES - 1}, 0).rg;
    return uLevel > roof.r * 255.0 + 0.5 ? roof.g : 0.0;
  }
  #endif
  void cutRoof(vec3 world, vec2 home) {
    #ifdef UPPER
    float gone = max(goneAt(vec2(world.x, -world.z)), home.x > 0.0 ? goneAt(home) : 0.0);
    if (gone > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
    #endif
  }`;
