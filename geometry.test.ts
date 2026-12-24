import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { unzipSync } from "fflate";
import {
  design,
  lit,
  outer,
  plate,
  lid,
  cols,
  connect,
  N,
} from "./geometry.ts";
import { parts, assembly, archive } from "./model.ts";
const white = new Uint8ClampedArray(N * N * 4).fill(255);
test("reject uniform art, hidden art and dimensions outside the calibrated range", () => {
  for (const invert of [true, false])
    assert.throws(() => design(white, 128, invert, 72, 480));
  const center = white.slice();
  center.fill(0, 4 * ((N * N) / 2 + N / 2), 4 * ((N * N) / 2 + N / 2 + 1));
  assert.throws(() => design(center, 128, false, 72, 480));
  assert.throws(() => design(white, 128, false, 20, 20));
});
test("join diagonal contacts and both glue bands without wrapping across edges", () => {
  const cells = new Uint8Array(cols * 20);
  cells.fill(1, 0, cols);
  cells.fill(1, -cols);
  cells[cols * 5 + 30] = cells[cols * 6 + 31] = cells[cols * 12] = 1;
  assert.ok(connect(cells) > 0);
  const seen = new Set([0]);
  for (const i of seen)
    for (const j of [
      i - cols,
      i + cols,
      i % cols ? i - 1 : -1,
      (i + 1) % cols ? i + 1 : -1,
    ])
      if (cells[j]) seen.add(j);
  assert.equal(seen.size, cells.filter(Boolean).length);
});
// Asymmetric marks distinguish a mirror or a rotated panel from the correct view.
const art = white.slice();
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++) {
    const dx = x / N - 0.5,
      dy = 0.5 - y / N;
    if (
      (dx > -0.21 && dx < -0.11 && dy > 0.02 && dy < 0.33) ||
      (dx > 0.02 && dx < 0.35 && dy < -0.09 && dy > -0.16)
    ) {
      const j = 4 * (x + y * N);
      art.fill(0, j, j + 3);
    }
  }
test("direction, scale and supported extremes", () => {
  for (const height of [60, 90])
    for (const diameter of [320, 640]) {
      const d = design(art, 128, false, height, diameter);
      assert.equal(lit(d, -0.16 * diameter, 0.25 * diameter), false);
      assert.equal(lit(d, 0.16 * diameter, 0.25 * diameter), true);
      assert.equal(lit(d, 0.25 * diameter, -0.12 * diameter), false);
      assert.equal(lit(d, 0.25 * diameter, 0.12 * diameter), true);
      const objects = assembly(parts(d), height, false);
      const bounds = objects.map((obj) => new T.Box3().setFromObject(obj));
      const near = (v: number, w: number) => assert.ok(Math.abs(v - w) < 1e-4);
      near(bounds[1].min.z, plate);
      near(bounds[1].max.z, height - 7);
      near(bounds[2].min.z, lid(height));
      for (const box of bounds.slice(3)) {
        near(box.min.z, plate);
        near(box.max.z, lid(height));
        assert.ok(box.min.x >= -outer - 0.0001 && box.max.y <= outer + 0.0001);
      }
    }
});
test("ray tracing exported STLs agrees with wall preview through all four sides", () => {
  const d = design(art, 128, false, 72, 480);
  const items = parts(d);
  const files = unzipSync(archive(items, ""));
  assert.equal(Object.keys(files).length, 8);
  for (const obj of items)
    obj.geometry = new STLLoader().parse(
      new Uint8Array(files[obj.name + ".stl"]).buffer,
    );
  const objects = assembly(items, d.height, false);
  const ray = new T.Raycaster();
  ray.ray.origin.set(0, 0, d.height);
  let count = 0;
  for (let i = -12; i <= 12; i++)
    for (let j = -12; j <= 12; j++) {
      const x = i * 21 + 0.327,
        y = j * 21 + 0.753;
      if (Math.max(Math.abs(x), Math.abs(y)) < outer) continue;
      ray.ray.direction.set(x, y, -d.height);
      ray.far = ray.ray.direction.length();
      ray.ray.direction.normalize();
      const hits = ray.intersectObjects(objects, false);
      assert.equal(hits.length === 0, lit(d, x, y), `ray at ${x},${y}`);
      count++;
    }
  assert.equal(count, 600);
});
