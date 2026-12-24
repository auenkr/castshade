import assert from "node:assert/strict";
import { test } from "node:test";
import { rankDesigns } from "../src/editor/autoHeight.ts";
import { N } from "../src/editor/geometry.ts";

test("automatic LED position adapts to artwork and rejects a blank mask", () => {
  const pixels = new Uint8ClampedArray(N * N * 4).fill(255);
  assert.throws(() => rankDesigns(pixels, 128, false, 750), /No contrast/);
  function circle(radius: number) {
    for (let i = 0; i < N * N; i++) {
      if (Math.hypot((i % N) - N / 2, Math.floor(i / N) - N / 2) < radius)
        pixels.fill(0, i * 4, i * 4 + 3);
    }
    const ranked = rankDesigns(pixels, 128, false, 750);
    assert.deepEqual(
      ranked.map(({ box }) => box.height).sort((a, b) => a - b),
      [60, 66, 72, 78, 84, 90],
    );
    assert.ok(
      ranked.every(
        ({ score }) => Number.isFinite(score) && score <= ranked[0].score,
      ),
    );
    return ranked[0].box.height;
  }
  assert.notEqual(circle(144), circle(235));
});
