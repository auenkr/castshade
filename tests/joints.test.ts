import { test } from "node:test";
import assert from "node:assert/strict";
import Module, { type Manifold } from "manifold-3d";
import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildFrame } from "../scripts/frame.ts";
import { arm, cornerWay, corners } from "../src/editor/led.ts";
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
    frame.armAt90,
  ]);
});
for (const [height, diameter] of [
  [60, 320],
  [90, 750],
]) {
  test(`joints at ${height} mm: parts clear, latches hold, sides lift out alone, arm swaps`, () => {
    const items = parts(design(art, 128, false, height, diameter));
    const built = assembly(items, height, false, corners[0]);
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
    // The arm in each corner, with its barb apart from the rest.
    const arms = corners.map((corner) => {
      const whole = solid(assembly(items, height, false, corner)[6]);
      const [x, y] = cornerWay(corner).map((v) => v * Math.SQRT1_2);
      const barb = whole.intersect(
        box(2, 9, 4)
          .translate([arm.near - 0.99, 0, plate + 1.5])
          .rotate([0, 0, (Math.atan2(y, x) * 180) / Math.PI]),
      );
      const flex = (by: number) => barb.translate([x * by, y * by, 0]);
      return { corner, x, y, barb, rest: whole.subtract(barb), flex };
    });
    const seatedArm = ({ rest, flex }: (typeof arms)[number]) =>
      rest.add(flex(arm.latch.bend + 0.01));
    const solids = [
      ...printed.slice(0, 2),
      ...sides.map((s) =>
        wasm.Manifold.union([
          s.rest,
          ...s.barbs.map((b) => bend(b, latch.preload + 0.01)),
        ]),
      ),
      seatedArm(arms[0]),
    ];
    for (let i = 0; i < 7; i++)
      for (let j = 0; j < i; j++)
        assert.ok(
          overlap(solids[i], solids[j]) < 1e-3,
          `${partNames[i]} collides with ${partNames[j]}`,
        );
    // One arm fits every corner, clicks in there and comes out again.
    const shell = wasm.Manifold.union(solids.slice(0, 6));
    const [wall, cover] = solids;
    for (const one of arms) {
      const { corner, x, y, barb, rest, flex } = one;
      const seated = seatedArm(one);
      assert.ok(overlap(seated, shell) < 1e-3, `the ${corner} arm collides`);
      const pull = (m: Manifold, up: number) =>
        overlap(m.translate([0, 0, up]), wall);
      assert.ok(barb.volume() > 1);
      assert.ok(pull(barb, 0) > 0.01, `the ${corner} arm is loose`);
      assert.ok(pull(barb, 0.2) > 0.1, `the ${corner} arm does not hold`);
      // The strip bends out of the way within its slit, without the cover.
      const freed = rest.add(flex(arm.latch.barb + arm.fit));
      assert.ok(arm.latch.barb + arm.fit < arm.latch.slit);
      const open = wasm.Manifold.union([wall, ...solids.slice(2, 6)]);
      for (const up of [0, 0.1, 0.5, 1, 2, 3, 5, 8, 20, 60])
        assert.ok(
          overlap(freed.translate([0, 0, up]), open) < 1e-3,
          `the ${corner} arm is trapped at ${up} mm`,
        );
      // Its own socket stops it on all sides. The cover keeps it down.
      const slack = arm.fit + 0.05;
      for (const [dx, dy, dz] of [
        [x * 0.1, y * 0.1, 0],
        [-x * slack, -y * slack, 0],
        [-y * slack, x * slack, 0],
        [y * slack, -x * slack, 0],
        [0, 0, -0.05],
      ])
        assert.ok(
          overlap(rest.translate([dx, dy, dz]), wall) > 0.02,
          `the ${corner} arm has play`,
        );
      const lifted = rest.translate([0, 0, arm.tab.clear + 0.05]);
      assert.ok(overlap(lifted, cover) > 0.1);
      // The ring on the cover keeps the LED in the middle, whichever way the
      // long arm is pushed.
      for (const [dx, dy] of [
        [-y, x],
        [y, -x],
        [x, y],
        [-x, -y],
      ])
        assert.ok(
          overlap(rest.translate([dx * 0.45, dy * 0.45, 0]), cover) > 0.02,
          `the ${corner} LED is not centered`,
        );
      // The wires run through the groove and the corner hole without touching
      // anything, also when they are a little off.
      const others = shell.add(seated);
      for (const run of wires(height, corner)) {
        const wire = solid(run);
        for (const dx of [-0.1, 0, 0.1])
          for (const dy of [-0.1, 0, 0.1])
            assert.ok(
              overlap(wire.translate([dx, dy, 0]), others) < 1e-3,
              `${corner} wire is blocked`,
            );
        const { min, max } = wire.boundingBox();
        assert.ok(min[2] > 0.3 && max[2] < lid(height));
        assert.ok(Math.max(-min[0], max[0], -min[1], max[1]) < 60.01);
      }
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
      // The ring behind every socket is unbroken, so no light leaks out. The
      // notch for the arm starts beyond the last socket.
      assert.ok(key.x + key.width / 2 + joint.fit < 51.5);
      const depth = joint.rimWidth - joint.pocket - 0.02;
      for (const z of [
        plate + joint.rimHeight / 2,
        lid(height) - joint.rimHeight / 2,
      ]) {
        const back = place(
          box(depth, 103, joint.rimHeight - 0.02).translate([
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
