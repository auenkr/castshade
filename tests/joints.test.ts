import { test } from "node:test";
import assert from "node:assert/strict";
import Module, { type Manifold } from "manifold-3d";
import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildFrame } from "../scripts/frame.ts";
import { ledSpec } from "../src/editor/led.ts";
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
import { assembly, parts, partNames, wires } from "../src/editor/model.ts";

const wasm = await Module();
wasm.setup();
const art = new Uint8ClampedArray(N * N * 4).fill(255);
for (let i = 0; i < N * N; i++)
  if (Math.hypot((i % N) - 330, Math.floor(i / N) - 420) < 190)
    art.fill(0, 4 * i, 4 * i + 3);

function solid(mesh: T.Mesh): Manifold {
  const source = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  source.deleteAttribute("normal");
  source.deleteAttribute("uv");
  const g = mergeVertices(source);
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
  assert.deepEqual(await buildFrame(), [
    frame.wallPlate,
    frame.frontCover,
    frame.pictureCover,
    frame.ledPost,
  ]);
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
    const printed = built.map(solid);
    const place = (m: Manifold, side: number) =>
      m.rotate([
        0,
        0,
        (Math.atan2(axes[side][1], axes[side][0]) * 180) / Math.PI,
      ]);
    const box = (x: number, y: number, z: number) =>
      wasm.Manifold.cube([x, y, z], true);
    // The barbs at the rear and front, apart from the side they grow from.
    const sides = axes.map((_, side) => {
      const panel = printed[side + 2];
      const barbs = [
        [plate, 1],
        [lid(height), -1],
      ].map(([from, away]) => ({
        away,
        part: panel.intersect(
          place(
            box(4, 9, 3.2).translate([R - 2.01, 0, from + 1.6 * away]),
            side,
          ),
        ),
      }));
      return {
        barbs,
        rest: panel.subtract(wasm.Manifold.union(barbs.map((b) => b.part))),
      };
    });
    // Once seated, the lip holds each strip slightly bent.
    const bend = (b: { away: number; part: Manifold }, by: number) =>
      b.part.translate([0, 0, b.away * by]);
    const solids = [
      ...printed.slice(0, 2),
      ...sides.map((s) =>
        wasm.Manifold.union([
          s.rest,
          ...s.barbs.map((b) => bend(b, latch.preload + 0.01)),
        ]),
      ),
    ];
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < i; j++)
        assert.ok(
          overlap(solids[i], solids[j]) < 1e-3,
          `${partNames[i]} collides with ${partNames[j]}`,
        );
    // The wires run through the grooves and corner holes without touching, also
    // when they are a little off, and they leave behind the wall plate.
    for (const corner of ["left", "right"] as const)
      for (const run of wires(height, corner)) {
        const wire = solid(run);
        const slack = [-0.1, 0, 0.1].flatMap((x) =>
          [-0.1, 0, 0.1].map((y) => wire.translate([x, y, 0])),
        );
        for (const moved of slack)
          for (const part of solids)
            assert.ok(overlap(moved, part) < 1e-3, `${corner} wire is blocked`);
        const { min, max } = wire.boundingBox();
        assert.ok(min[2] > 0.3 && max[2] < lid(height) + ledSpec.channelDepth);
        assert.ok(Math.max(-min[0], max[0], -min[1], max[1]) < 60.01);
      }
    axes.forEach(([nx, ny], side) => {
      const others = wasm.Manifold.union(
        solids.filter((_, i) => i !== side + 2),
      );
      const { barbs, rest } = sides[side];
      const panel = solids[side + 2];
      const pull = (m: Manifold, out: number) =>
        overlap(m.translate([nx * out, ny * out, 0]), others);
      for (const barb of barbs) {
        const { part } = barb;
        // The seated lip bends the strip, even after the side moves in fully.
        assert.ok(pull(part, 0) > 0.1);
        assert.ok(pull(part, -joint.clearance) > 0.1);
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
        const tilt = (m: Manifold, angle: number, out: number, slide: number) =>
          m
            .rotate([0, 0, (-Math.atan2(ny, nx) * 180) / Math.PI])
            .translate([-R, 0, -hinge])
            .rotate([0, end ? angle : -angle, 0])
            .translate([R + out, 0, hinge + (end ? -slide : slide)])
            .rotate([0, 0, (Math.atan2(ny, nx) * 180) / Math.PI]);
        const freed = (b: (typeof barbs)[number]) =>
          b.part.translate([0, 0, b.away * latch.release]);
        const held = barbs[1 - end];
        const seated = bend(held, latch.preload + 0.15);
        // The side finds its own place within its clearance as it turns.
        const fits = (pieces: Manifold[], angle: number, out: number) =>
          [0, 0.02, 0.04, 0.07].some((slide) =>
            pieces.every(
              (piece) => overlap(tilt(piece, angle, out, slide), others) < 1e-3,
            ),
          );
        for (const step of [0.25, 0.5, 0.75, 1])
          assert.ok(
            fits([rest, freed(lifted), seated], free * step, 0.1 * step),
            `${names[side]} jams when tilted`,
          );
        for (const out of [0.5, 1, 2, 3, 4, 8])
          assert.ok(
            fits([rest, freed(lifted), freed(held)], free, out),
            `${names[side]} jams on the way out`,
          );
      });
      // The latches push the side away from both ends. Its keys almost touch
      // their sockets there, so the box cannot stretch and the LED stays put.
      for (const z of [-joint.seat - 0.03, joint.seat + 0.03])
        assert.ok(
          overlap(rest.translate([0, 0, z]), others) > 0.05,
          `${names[side]} has play`,
        );
      // Any other push meets the frame within the clearance.
      const slack = joint.end + 0.05;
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
          box(depth, 106, joint.rimHeight - 0.02).translate([
            R - joint.clearance - joint.rimWidth + 0.01 + depth / 2,
            0,
            z,
          ]),
          side,
        );
        assert.ok(Math.abs(overlap(back, others) - back.volume()) < 0.01);
      }
    });
  });
}
