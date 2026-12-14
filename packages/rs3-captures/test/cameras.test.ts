import { test } from "node:test";
import assert from "node:assert/strict";
import { leaning, PLAYER_VIEW, tile } from "../../rs3-server/src/content/cutscene.ts";
import { EXPLAINED, SCENES } from "../../rs3-server/src/content/quests/necromancy/shots.ts";
import { readCapture } from "../src/packets.ts";

// Written by hand in RSProx's layout, with the numbers of the cameras of R13.
const at = (plane: number) => `    [player_info]\n        [idle] player=(index=7, name=Tester, coord=(1038, 1774, ${plane}))`;
const read = (...ticks: string[]) => readCapture(`local player index: 7\n${ticks.map((lines, i) => `[${i}]\n${lines}\n`).join("")}`).ticks;
/** A copy of the City of Um: 8000 tiles further east and 1088 further south, and beyond its edge an empty zone again and again. */
const COPY = `    [rebuild_region] zonex=1128, zonez=88, mode=1, widthinzones=32, lengthinzones=32, basetile=(8896, 576, 0)
        [build_area]
            - source=(8, 8, 0), dest=(8888, 576, 0), rotation=0
            - source=(896, 1664, 0), dest=(8896, 576, 0), rotation=0
            - source=(896, 1672, 0), dest=(8896, 584, 0), rotation=0
            - source=(8, 8, 0), dest=(8888, 584, 0), rotation=0`;
type Point = [x: number, height: number, z: number];
const path = (name: string, [x, y, z]: Point) => `        [${name}] type=paths, subtype=3
            [paths]
                [path] factor=0.0, pointcount=2
                    [points]${`
                        [point] weight=0.0
                            [position] x=${x}.0, y=${y}.0, z=${z}.0
                            [control] x=${x}.0, y=${y}.0, z=${z}.0`.repeat(2)}
            [parameters]
                [parameters] value0=1.0, value1=1.0`;
const spline = (view: number, place: Point, target: Point) => `    [camera_update] headerflags=224, settingsmask=32
        [settings]
            [setting] bit=5, first=1.0, second=${view}
${path("look", target)}\n${path("position", place)}`;
const byTile = (place: [number, number, number], target: [number, number, number], speed = 100) => (["cam_moveto", "cam_lookat"] as const)
  .map((name, i) => { const [x, z, height] = [place, target][i]; return `    [${name}] localx=${x}, localz=${z}, height=${height}, speed=${speed}, accel=${speed}`; }).join("\n");

test("a camera in a copy is where it would be on the map, with the view that was sent", () => {
  const ticks = read(`${COPY}\n${spline(0.71754134, [4628224, 8400, 345856], [4626688, 7400, 357120])}`, spline(0.5483349, [4626176, 8400, 348928], [4631808, 8000, 344832]), spline(0.6219966, [4627712, 8800, 355584], [4627712, 8000, 347392]));
  const shots = ticks.flatMap(({ server }) => server).map((p) => { assert.ok(p.type === "cutscene_camera"); assert.deepEqual([p.place.speed, p.target.speed], [65535, 65535], "a cut"); return { view: p.fov, place: p.place.to, target: p.target.to }; });
  assert.deepEqual(shots, [SCENES.site, SCENES.death, SCENES.trolls]);
});

test("a camera by tile counts from the corner of the scene, in a copy too, and from the ground that the player walks on", () => {
  const ticks = read("    [rebuild_normal] basetile=(3016, 3160, 0), centerzonex=393, centerzonez=411", `${at(0)}\n${byTile([84, 158, 700], [92, 129, 700], 232)}`, "    [cam_smoothreset]",
    `${COPY}\n${at(1)}\n${byTile([142, 109, 500], [142, 112, 0])}`, "    [cam_reset]", byTile([142, 109, 500], [142, 112, 0]), byTile([141, 107, 200], [141, 110, 0], 10));
  const [draynor, pedestal, , glide] = ticks.flatMap(({ onGround }) => onGround);
  assert.deepEqual([draynor.plane, draynor.camera.place.to, draynor.camera.target.to, draynor.camera.fov], [0, tile(3100, 3318, 0, 700), tile(3108, 3289, 0, 700), PLAYER_VIEW]);
  const onGround = (point: { x: number; y: number; height: number }, ground: number) => ({ ...point, height: point.height + ground });
  assert.equal(pedestal.plane, 1);
  assert.deepEqual(leaning({ place: onGround(pedestal.camera.place.to, 6816), target: onGround(pedestal.camera.target.to, 6784), view: PLAYER_VIEW }), EXPLAINED.pedestal);
  assert.deepEqual([glide.camera.place.from, glide.camera.place.speed, glide.camera.place.accel], [tile(1038, 1773, 0, 500), 10, 10], "it glides from where it was");
  assert.deepEqual(ticks.flatMap(({ server }) => server).map((p) => p.type), ["camera_return", "camera"]);
});

test("without the corner a camera by tile is left out and counted", () => {
  const { ticks, skipped } = readCapture(`local player index: 7\n[0]\n${byTile([84, 158, 700], [92, 129, 700])}\n`);
  assert.deepEqual([ticks[0].onGround, [...skipped]], [[], [["cam_moveto", 1], ["cam_lookat", 1]]]);
});
