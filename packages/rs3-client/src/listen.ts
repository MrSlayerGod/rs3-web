import type { FollowCamera } from "./followCamera.ts";
import type { GameInterface } from "./gameInterface.ts";

/** Pixels that a wheel which counts lines scrolls for each. */
const LINE = 33;
/** Reload, full screen and tools stay the browser's, though the game hears of every key. */
const BROWSERS_OWN = ["F5", "F11", "F12"];

/** Hands the mouse and the keyboard to the screen in front and to the camera; `pressRun` hears of the key for running. Clicks are for {@link Mouse}. */
export function listen(canvas: HTMLCanvasElement, camera: FollowCamera, front: () => GameInterface | null, pressRun: () => void) {
  addEventListener("pointermove", (e) => front()?.move(e.clientX, e.clientY));
  canvas.addEventListener("pointerdown", (e) => { if (e.button === 0) front()?.press(); });
  addEventListener("pointerup", (e) => { if (e.button === 0) front()?.release(); });
  addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey || e.altKey) && !e.getModifierState("AltGraph")) return; // the browser's
    const ui = front(), typing = ui?.typing;
    if ((ui?.key(e) || e.key === "Tab") && !BROWSERS_OWN.includes(e.key)) e.preventDefault(); // the browser's other shortcuts on plain keys
    if (!typing && e.key.toLowerCase() === "r" && !e.repeat) pressRun();
  });
  addEventListener("paste", (e) => front()?.paste(e.clipboardData?.getData("text/plain") ?? ""));
  addEventListener("keydown", (e) => { if (camera.key(e.key, true)) e.preventDefault(); });
  addEventListener("keyup", (e) => { camera.key(e.key, false); });
  addEventListener("blur", () => camera.releaseKeys());
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); if (front()?.wheel(Math.sign(e.deltaY))) return; camera.wheel(e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * LINE : e.deltaY); }, { passive: false });
  canvas.addEventListener("pointerdown", (e) => { if (e.button === 1) { e.preventDefault(); canvas.setPointerCapture(e.pointerId); } });
  canvas.addEventListener("pointermove", (e) => { if (e.buttons & 4) camera.drag(e.movementX, e.movementY); });
}
