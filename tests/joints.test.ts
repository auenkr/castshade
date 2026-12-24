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
  lid,
  N,
  names,
  outer,
  plate,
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
  test(`joints at ${height} mm: parts clear, sides lift out alone, screws line up`, () => {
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
      // Pull straight out with everything else still assembled.
      for (const out of [0.05, 0.5, 1, 2, 4, 8, 20])
        assert.ok(
          overlap(panel.translate([nx * out, ny * out, 0]), others) < 1e-3,
          `${names[side]} is trapped`,
        );
      // Pushing in or toward either end meets the frame within the clearance.
      const slack = joint.clearance + 0.05;
      for (const [x, y, z] of [
        [-nx * slack, -ny * slack, 0],
        [0, 0, slack],
        [0, 0, -slack],
      ])
        assert.ok(overlap(panel.translate([x, y, z]), others) > 0.1);
      for (const x of [-joint.screwX, joint.screwX])
        for (const z of [plate + joint.rear, lid(height) - joint.front]) {
          const place = (m: Manifold, depth: number) =>
            m
              .rotate([0, 90, 0])
              .translate([outer - depth, 0, 0])
              .rotate([0, 0, (Math.atan2(ny, nx) * 180) / Math.PI])
              .translate([ny * x, -nx * x, z]);
          const rod = (r: number, depth: number, length: number) =>
            place(wasm.Manifold.cylinder(length, r, r, 48), depth);
          // M2 x 6: free through the side, biting only in the frame.
          assert.ok(overlap(rod(1, 5.9, 5.9), panel) < 1e-3, "side hole");
          assert.ok(overlap(rod(0.8, 5.9, 5.9), others) < 1e-3, "pilot");
          assert.ok(overlap(rod(1, 5.9, 3.8), others) > 2, "thread");
          // Conical head up to 3.8 mm wide sits below the outside face.
          const head = place(wasm.Manifold.cylinder(0.9, 1, 1.9, 48), 0.95);
          assert.ok(overlap(head, panel) < 1e-3, "countersink");
        }
    });
  });
}
