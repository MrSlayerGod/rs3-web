import * as THREE from "three";
import { batchGeometry } from "../batchMesh.ts";
import type { GpuMaterials } from "../gpuMaterials.ts";
import type { EnvUniforms } from "../lighting.ts";
import { createSkyMaterial } from "../skyMaterial.ts";
import type { FromWorker, ToWorker } from "./protocol.ts";

const CHANGE_MS = 1000;

/** A loaded sky dome (lighting.md section 4.8): one mesh per alpha class, its own material so it can fade. */
interface Sky { id: number; group: THREE.Group; material: THREE.ShaderMaterial }

/** The sky domes of the environments. One turns into the next evenly, once that has loaded. */
export class Skies {
  private readonly materials: GpuMaterials;
  private readonly env: EnvUniforms;
  private readonly ask: (message: ToWorker) => void;
  /** by config id; null = none or failed */
  private readonly skies = new Map<number, Sky | null | "pending">();
  private readonly scene = new THREE.Scene();
  private now: Sky | null = null;
  private old: Sky | null = null;
  private since = 0;
  private wanted = -1;
  constructor(materials: GpuMaterials, env: EnvUniforms, ask: (message: ToWorker) => void) { this.materials = materials; this.env = env; this.ask = ask; }

  select(id: number) {
    if (id === this.wanted) return;
    this.wanted = id;
    if (id >= 0 && !this.skies.has(id)) { this.skies.set(id, "pending"); this.ask({ type: "skybox", id }); return; }
    this.show();
  }
  private show() {
    const next = this.skies.get(this.wanted) ?? null;
    if (next === "pending" || next === this.now) return;
    if (this.old) this.scene.remove(this.old.group);
    [this.old, this.now, this.since] = [this.now, next, performance.now()];
    if (next) this.scene.add(next.group);
  }

  receive({ id, parts }: Extract<FromWorker, { type: "skybox" }>) {
    let sky: Sky | null = null;
    if (parts?.length) {
      const group = new THREE.Group(), material = createSkyMaterial(this.materials, this.env);
      for (const part of parts) {
        const mesh = new THREE.Mesh(batchGeometry(part), material);
        mesh.frustumCulled = false;
        mesh.renderOrder = part.alpha; // opaque, cutout, then blended parts
        group.add(mesh);
      }
      sky = { id, group, material };
    }
    this.skies.set(id, sky);
    if (id === this.wanted) this.show();
  }

  /** Whether this is the sky there is now, or there is none to wait for. */
  isShown(id: number) { return id < 0 || this.now?.id === id || this.skies.get(id) === null; }

  /** Draws the domes around the camera into the current target (cleared to the fog colour before). */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    if (!this.scene.children.length) return;
    const t = Math.min(1, (performance.now() - this.since) / CHANGE_MS);
    if (this.now) this.now.material.uniforms.uSkyAlpha.value = this.old ? t : 1;
    if (this.old) {
      this.old.material.uniforms.uSkyAlpha.value = 1 - t;
      if (t >= 1) { this.scene.remove(this.old.group); this.old = null; }
    }
    for (const dome of this.scene.children) dome.position.setFromMatrixPosition(camera.matrixWorld);
    this.scene.updateMatrixWorld();
    renderer.render(this.scene, camera);
  }
  /** The same, as bright as light probes see it. */
  drawForProbe(renderer: THREE.WebGLRenderer, camera: THREE.Camera, gain: number) {
    if (!this.now) return;
    const { uSkyGain } = this.now.material.uniforms, fog = this.env.uFogAmount.value;
    uSkyGain.value = gain; this.env.uFogAmount.value = 0;
    this.draw(renderer, camera);
    uSkyGain.value = 0; this.env.uFogAmount.value = fog;
  }

  dispose() {
    for (const sky of this.skies.values()) if (sky && sky !== "pending") { sky.material.dispose(); for (const mesh of sky.group.children) (mesh as THREE.Mesh).geometry.dispose(); }
  }
}
