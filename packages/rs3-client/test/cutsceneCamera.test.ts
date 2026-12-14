import { test } from "node:test";
import assert from "node:assert/strict";
import { CameraReturn, viewOf } from "../src/cutsceneCamera.ts";
import { cameraStand } from "../../rs3-render/src/WorldRenderer.ts";

test("the camera glides back from a film in two seconds, fast at first, to wherever the player is by then", () => {
  const still = (x: number) => ({ place: { x, y: 0, height: 10 }, target: { x, y: 8, height: 2 }, fov: 45 });
  const back = new CameraReturn({ ...still(8), fov: 53 });
  assert.deepEqual(back.towards(still(0), 0), { ...still(8), fov: 53 });
  const half = back.towards(still(0), 1000)!;
  assert.deepEqual([half.place.x, half.target.x, half.fov], [1, 1, 46]);
  assert.equal(back.towards(still(16), 0)!.place.x, 15, "they walked on");
  assert.equal(back.towards(still(16), 1000), null);
});

test("a view of the player's camera stands and looks as the camera itself", () => {
  for (const [yaw, pitch] of [[0, 128], [512, 300], [1800, 384]]) {
    const { place, target } = viewOf({ focusX: 100, focusY: 200, plane: 0, yaw, pitch, zoom: 9 }, 3, 45), { behind, height } = cameraStand(pitch, 9), turn = (yaw / 2048) * 2 * Math.PI;
    const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
    near(place.height, 3 + height); near(Math.hypot(target.x - place.x, target.y - place.y), Math.abs(behind));
    near(Math.atan2(place.height - target.height, behind), (pitch / 2048) * 2 * Math.PI);
    near(target.x - place.x, Math.sin(turn) * behind); near(target.y - place.y, Math.cos(turn) * behind);
  }
});
