import { test } from "node:test";
import assert from "node:assert/strict";
import Module, { type Manifold } from "manifold-3d";
import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildFrame } from "../scripts/frame.ts";
import * as frame from "../src/editor/frame.ts";
import {
  axes,
  design,
  joint,
  key,
  latch,
  lid,
  N,
  names,
  plate,
  R,
} from "../src/editor/geometry.ts";
import { assembly, parts, partNames } from "../src/editor/model.ts";

const wasm = await Module();
wasm.setup();
const art = new Uint8ClampedArray(N * N * 4).fill(255);
for (let i = 0; i < N * N; i++)
  if (Math.hypot((i % N) - 330, Math.floor(i / N) - 420) < 190)
    art.fill(0, 4 * i, 4 * i + 3);

function solid(mesh: T.Mesh): Manifold {
  const g = mergeVertices(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
  const m = new wasm.Manifold(
    new wasm.Mesh({
      numProp: 3,
      vertProperties: new Float32Array(g.getAttribute("position").array),
      triVerts: new Uint32Array(g.index!.array),
    }),
  );
  assert.equal(m.status(), "NoError");
  assert.ok(m.volume() > 0);
  return m;
}
const overlap = (a: Manifold, b: Manifold) => a.intersect(b).volume();

test("the committed frame matches its generator", async () => {
  assert.deepEqual(await buildFrame(), [frame.wallPlate, frame.frontCover]);
});
for (const [height, diameter] of [
  [60, 320],
  [90, 750],
]) {
  test(`joints at ${height} mm: parts clear, latches hold, sides lift out alone`, () => {
    const built = assembly(
      parts(design(art, 128, false, height, diameter)),
      height,
      false,
    );
    assert.deepEqual(
      built.map((o) => o.name),
      partNames,
    );
    const solids = built.map(solid);
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < i; j++)
        assert.ok(
          overlap(solids[i], solids[j]) < 1e-3,
          `${partNames[i]} collides with ${partNames[j]}`,
        );
    axes.forEach(([nx, ny], side) => {
      const others = wasm.Manifold.union(
        solids.filter((_, i) => i !== side + 2),
      );
      const panel = solids[side + 2];
      const place = (m: Manifold) =>
        m.rotate([0, 0, (Math.atan2(ny, nx) * 180) / Math.PI]);
      const box = (x: number, y: number, z: number) =>
        wasm.Manifold.cube([x, y, z], true);
      // The barbs at the rear and front, without the side they grow from.
      const barbs = [
        [plate, 1],
        [lid(height), -1],
      ].map(([from, away]) => ({
        away,
        part: panel.intersect(
          place(box(4, 9, 3.2).translate([R - 2.01, 0, from + 1.6 * away])),
        ),
      }));
      const rest = panel.subtract(
        wasm.Manifold.union(barbs.map((b) => b.part)),
      );
      const pull = (m: Manifold, out: number) =>
        overlap(m.translate([nx * out, ny * out, 0]), others);
      for (const { part } of barbs) {
        assert.ok(part.volume() > 40);
        // Each latch has little play and blocks the way out by itself.
        assert.ok(pull(part, 0.3) > 0.1, `${names[side]} latch is loose`);
        assert.ok(pull(part, 1) > 1, `${names[side]} latch does not hold`);
      }
      // Pull straight out with everything else still assembled and only the
      // barbs pushed aside, by less than the width of the slit.
      assert.ok(latch.release < latch.slit);
      const released = [
        rest,
        ...barbs.map((b) => b.part.translate([0, 0, b.away * latch.release])),
      ];
      for (const out of [0, 0.05, 0.5, 1, 1.5, 2, 3, 4, 8, 20])
        for (const part of released)
          assert.ok(pull(part, out) < 1e-3, `${names[side]} is trapped`);
      // The assembly guide lifts one end first. Tilt that end until its keys
      // are free while the other end stays latched, then pull the side off.
      const length = lid(height) - plate;
      const free =
        (Math.asin((key.length + 0.1) / (length - key.high)) * 180) / Math.PI;
      barbs.forEach((lifted, end) => {
        const hinge = end ? plate : lid(height);
        const slide = end ? 0.03 : -0.03; // within the end clearance
        const tilt = (m: Manifold, angle: number, out: number) =>
          m
            .rotate([0, 0, (-Math.atan2(ny, nx) * 180) / Math.PI])
            .translate([-R, 0, -hinge])
            .rotate([0, end ? angle : -angle, 0])
            .translate([R + out, 0, hinge + slide])
            .rotate([0, 0, (Math.atan2(ny, nx) * 180) / Math.PI]);
        const freed = (b: (typeof barbs)[number]) =>
          b.part.translate([0, 0, b.away * latch.release]);
        const held = barbs[1 - end];
        for (const step of [0.25, 0.5, 0.75, 1])
          for (const part of [rest, freed(lifted), held.part])
            assert.ok(
              overlap(tilt(part, free * step, 0.1 * step), others) < 1e-3,
              `${names[side]} jams when tilted`,
            );
        for (const out of [0.5, 1, 2, 3, 4, 8])
          for (const part of [rest, freed(lifted), freed(held)])
            assert.ok(
              overlap(tilt(part, free, out), others) < 1e-3,
              `${names[side]} jams on the way out`,
            );
      });
      // Any other push meets the frame within the clearance.
      const slack = joint.clearance + 0.05;
      const sideways = joint.fit + 0.05;
      for (const [x, y, z] of [
        [-nx * slack, -ny * slack, 0],
        [0, 0, slack],
        [0, 0, -slack],
        [ny * sideways, nx * sideways, 0],
        [-ny * sideways, -nx * sideways, 0],
      ])
        assert.ok(overlap(panel.translate([x, y, z]), others) > 0.1);
      // The ring behind every socket is unbroken, so no light leaks out.
      const depth = joint.rimWidth - joint.pocket - 0.02;
      for (const z of [
        plate + joint.rimHeight / 2,
        lid(height) - joint.rimHeight / 2,
      ]) {
        const back = place(
          box(depth, 46, joint.rimHeight - 0.02).translate([
            R - joint.clearance - joint.rimWidth + 0.01 + depth / 2,
            0,
            z,
          ]),
        );
        assert.ok(Math.abs(overlap(back, others) - back.volume()) < 0.01);
      }
    });
  });
}
