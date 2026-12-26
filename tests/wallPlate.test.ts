import { unzipSync } from "fflate";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { wallPlate } from "../src/editor/frame.ts";
import { mount } from "../src/editor/wallPlate.ts";
import { validateMesh } from "../src/editor/model.ts";
import {
  mountSpacing,
  plate,
  joint,
  R,
  outer,
  start,
} from "../src/editor/geometry.ts";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

function reloaded() {
  const source = new T.BufferGeometry();
  source.setAttribute(
    "position",
    new T.Float32BufferAttribute(wallPlate.position, 3),
  );
  source.setIndex(wallPlate.index);
  const bytes = new STLExporter().parse(new T.Mesh(source), {
    binary: true,
  });
  const geometry = new STLLoader().parse(bytes.buffer);
  geometry.deleteAttribute("normal");
  const merged = mergeVertices(geometry);
  validateMesh(merged);
  return new T.Mesh(merged);
}
test("both keyholes admit the head, slide up the shank and capture the head", () => {
  const part = reloaded();
  function solid(x: number, y: number) {
    return (
      new T.Raycaster(
        new T.Vector3(x, y, -1), // from the wall, up to the front of the plate
        new T.Vector3(0, 0, 1),
        0,
        1 + plate - 0.01,
      ).intersectObject(part, false).length > 0
    );
  }
  assert.equal(mountSpacing, 64);
  for (const x of [-32, 32]) {
    for (let i = 0; i < 72; i++) {
      const a = (i * Math.PI) / 36;
      const check = (y: number, r: number) =>
        solid(x + r * Math.cos(a), y + r * Math.sin(a));
      assert.ok(!check(-10, 4.25));
      for (let y = -10; y <= 0; y += 0.5) assert.ok(!check(y, 2));
    }
    for (const side of [-1, 1]) {
      assert.ok(solid(x + side * 3.5, 0));
      assert.ok(solid(x + side * 3.5, -4));
      assert.ok(!solid(x + side * 4.25, -10));
    }
    assert.ok(solid(x, 2.5));
  }
});
test("a black cap covers each screw slot and leaves room for the head", () => {
  const part = reloaded();
  const { room, wall } = mount.cap;
  const from = (x: number, y: number, z: number, way: number) =>
    new T.Raycaster(
      new T.Vector3(x, y, z),
      new T.Vector3(0, 0, way),
    ).intersectObject(part, false)[0]?.point.z;
  for (const side of [-1, 1])
    for (let y = -10; y <= 0; y++)
      for (let i = 0; i < 24; i++)
        for (const r of [0, 2, 4.3]) {
          const a = (i * Math.PI) / 12;
          const at = [side * 32 + r * Math.cos(a), y + r * Math.sin(a)];
          // An 8.5 mm head has free room above the plate everywhere on its way,
          // and nothing can be seen through the cap from the front.
          const roof = from(at[0], at[1], plate + 0.1, 1);
          assert.ok(Math.abs(roof - plate - room) < 1e-4);
          const top = from(at[0], at[1], 20, -1);
          assert.ok(Math.abs(top - roof - wall) < 1e-4);
        }
  // The shadow of the caps stays behind the box at every LED distance.
  const reach = Math.hypot(32 + 5.8, 10) + 5.8,
    height = plate + room + wall;
  for (let h = 60; h <= 90; h += 6)
    assert.ok((reach * h) / (h - height) < outer);
});
test("the registration rim clears the panels and stays inside the existing blocked area", () => {
  const part = reloaded();
  const bounds = new T.Box3().setFromObject(part);
  assert.equal(bounds.max.x, outer);
  assert.ok(Math.abs(bounds.max.z - plate - joint.rimHeight) < 1e-5);
  const radius = R - joint.clearance;
  for (const side of [-1, 1])
    for (const vertical of [true, false]) {
      const top = (r: number) =>
        new T.Raycaster(
          new T.Vector3(
            vertical ? 1.3 : r * side,
            vertical ? r * side : 1.3,
            20,
          ),
          new T.Vector3(0, 0, -1),
        ).intersectObject(part, false)[0].point.z;
      assert.ok(Math.abs(top(R) - plate) < 1e-5);
      assert.ok(Math.abs(top(radius - 0.8) - bounds.max.z) < 1e-5);
      assert.ok(Math.abs(top(radius - joint.rimWidth - 0.1) - plate) < 1e-5);
    }
  for (let h = 60; h <= 90; h += 6) {
    const corner = (radius * h) / (h - bounds.max.z);
    assert.ok(corner < (R * h) / (h - start));
  }
});

test("example downloads contain the current wall plate", () => {
  const plate = readFileSync("example/Wall-plate.stl");
  assert.equal(plate.length, 84 + 50 * plate.readUInt32LE(80));
  assert.equal(plate.readUInt32LE(80), wallPlate.index.length / 3);
  for (const name of ["Castshade", "Loki"]) {
    const files = unzipSync(readFileSync(`example/${name}.zip`));
    assert.equal(
      Object.keys(files).filter((f) => f.endsWith(".stl")).length,
      6,
    );
    assert.equal(Object.keys(files).length, 8);
    assert.ok(plate.equals(files["Wall plate.stl"]));
  }
});
