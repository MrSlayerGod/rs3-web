import { test } from "node:test";
import assert from "node:assert/strict";
import { FollowCamera } from "../src/followCamera.ts";
import { cameraStand } from "../../rs3-render/src/WorldRenderer.ts";

test("held arrow keys turn the camera until released; yaw wraps and pitch stops at its limits", () => {
  const c = new FollowCamera();
  assert.ok(c.key("ArrowRight", true));
  c.update(100);
  assert.ok(c.yaw > 1900 && c.yaw < 2048, `wrapped below zero: ${c.yaw}`);
  c.key("ArrowRight", false);
  c.update(1000);
  const { yaw } = c;
  c.update(100);
  assert.equal(c.yaw, yaw, "it runs out after the key is let go");
  c.key("ArrowUp", true); c.update(60_000);
  assert.equal(c.pitch, 384);
  c.releaseKeys(); c.drag(0, -10_000);
  assert.equal(c.pitch, 128);
  assert.equal(c.key("a", true), false);
});

test("the wheel zooms in and out within limits", () => {
  const c = new FollowCamera(), start = c.zoom;
  c.wheel(-100); assert.ok(c.zoom < start);
  c.wheel(-1e6); assert.equal(c.zoom, 4);
  c.wheel(1e6); assert.equal(c.zoom, 30);
});

test("it rises over ground that is in its way, and walks no lower than its lowest angle when the server puts it there", () => {
  const c = new FollowCamera();
  c.force(59, 0);
  assert.equal(c.pitch, 128);
  const flat = () => 0, hill = (_x: number, y: number) => (y < 98 ? 5 : 0);
  assert.equal(c.at(100, 100, 0, flat).pitch, 128);
  const { pitch } = c.at(100, 100, 0, hill);
  assert.ok(pitch > 200 && pitch < 512, `over the hill behind: ${pitch}`);
  const { behind, height } = cameraStand(pitch, c.zoom);
  assert.ok(height - hill(0, 100 - behind) >= 614 / 512);
  assert.equal(c.at(100, 100, 0, flat).pitch, pitch, "and stays there");
});

test("dragging to the left turns the camera as the right arrow does", () => {
  const c = new FollowCamera(), keys = new FollowCamera();
  c.drag(-10, 0); keys.key("ArrowRight", true); keys.update(100);
  assert.ok(c.yaw > 1900 && keys.yaw > 1900, `${c.yaw} and ${keys.yaw}`);
});
