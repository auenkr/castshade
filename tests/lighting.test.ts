import { test } from "node:test";
import assert from "node:assert/strict";
import { lightLevel, penumbra, spread } from "../src/editor/lighting.ts";
import { stops } from "../src/editor/projection.ts";

test("illumination falls smoothly into wall color across settings and LED colors", () => {
  for (const height of [60, 72, 90])
    for (const diameter of [320, 480, 640]) {
      let previous = 1;
      for (let i = 0; i <= 1100; i++) {
        const value = lightLevel(i / 1000, height, diameter);
        assert.ok(value <= previous && value >= 0);
        assert.ok(previous - value < 0.04);
        previous = value;
      }
      assert.ok(lightLevel(0.999, height, diameter) < 0.01);
      assert.equal(previous, 0);
      for (const color of ["#ff7396", "#61eece", "#ffcf8a"]) {
        const gradient = stops(color, height, diameter);
        assert.equal(gradient.at(-1)?.color, "rgb(25,23,25)");
      }
    }
});
test("edge transition increases with distance while the geometric mask stays binary", () => {
  const n = 800;
  const mask = Uint8Array.from({ length: n * n }, (_, i) =>
    i % n >= 400 ? 1 : 0,
  );
  const original = mask.slice();
  const softened = penumbra(mask, 72, 480);
  assert.deepEqual(mask, original);
  function transition(y: number) {
    const row = softened.slice(n * y + 330, n * y + 470);
    assert.equal(row[0], 0);
    assert.equal(row.at(-1), 255);
    return row.filter((v) => v > 5 && v < 250).length;
  }
  assert.ok(transition(280) > 0);
  assert.ok(transition(80) > transition(280));
  assert.ok(spread(190, 60) > spread(190, 90));
});

import { beam, wallLux } from "../src/editor/led.ts";
test("Kingbright beam and inverse-square wall illuminance at 20 mA", () => {
  assert.equal(beam(0), 1);
  assert.equal(beam(80), 0.5);
  assert.equal(beam(-80), 0.5);
  assert.equal(beam(95), 0);
  assert.equal(wallLux(0, 1000), 0.25);
  assert.equal(wallLux(0, 500), 1);
  assert.ok(
    Math.abs(wallLux(100, 100) - (0.25 * 0.872) / Math.SQRT2 / 0.02) < 1e-8,
  );
  assert.ok(spread(200, 90) > spread(200, 90, true));
});
