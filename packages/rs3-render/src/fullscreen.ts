import * as THREE from "three";

const scene = new THREE.Scene(), camera = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
scene.add(quad);

/** A step that computes every pixel of a target from textures. `main` sets `pixel`; `vUv` is where it is (0..1). */
export class FullscreenPass<U extends Record<string, THREE.IUniform>> {
  readonly material: THREE.ShaderMaterial;
  readonly uniforms: U;
  constructor(uniforms: U, glsl: string) {
    this.uniforms = uniforms;
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms,
      vertexShader: "out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: `precision highp float;\nlayout(location = 0) out highp vec4 pixel;\nin vec2 vUv;\n${glsl}`,
    });
  }
  render(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null) {
    quad.material = this.material;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
  }
  dispose() { this.material.dispose(); }
}

/** A picture in linear light that passes read from each other. */
export const picture = (width: number, height: number, options: THREE.RenderTargetOptions = {}) =>
  new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false, ...options });

/**
 * A picture of the world by itself. World materials write two more, for PostProcess: without a place for those Chrome
 * on Windows builds all their programs again, so there is one that nobody looks at.
 */
export function worldPicture(width: number, height: number, options: THREE.RenderTargetOptions = {}) {
  const target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: true, count: 3, ...options });
  for (const other of target.textures.slice(1)) { other.format = THREE.RedFormat; other.type = THREE.UnsignedByteType; }
  return target;
}
