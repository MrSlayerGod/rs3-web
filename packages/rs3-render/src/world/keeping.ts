import * as THREE from "three";

/** Draws something without clearing or a background of its own; afterwards the renderer and the scene are as they were. */
export function keeping<T>(renderer: THREE.WebGLRenderer, scene: THREE.Scene, draw: () => T): T {
  const target = renderer.getRenderTarget(), colour = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), { autoClear } = renderer, { background } = scene;
  renderer.autoClear = false;
  scene.background = null;
  try { return draw(); } finally {
    renderer.setRenderTarget(target);
    renderer.setClearColor(colour, alpha);
    renderer.autoClear = autoClear;
    scene.background = background;
  }
}
