import { test } from "node:test";
import assert from "node:assert/strict";
import { mesh, stencil, N } from "./geometry.ts";
const img = new Uint8ClampedArray(N * N * 4).fill(255);
test("reject empty or blocked aperture", () => {
  for (const invert of [true, false])
    assert.throws(() => stencil(img, 127, invert));
});
test("repair point contacts and connect isolated marks", () => {
  const pixels = img.slice();
  for (const i of [80 * N + 80, 81 * N + 81, 120 * N + 85])
    pixels.fill(0, i * 4, i * 4 + 3);
  const { a, bridges } = stencil(pixels, 127, false);
  assert.equal(bridges, 2);
  assert.ok(a[80 * N + 81] || a[81 * N + 80]);
  const seen = new Set([0]);
  for (const i of seen)
    for (const d of [1, -1, N, -N]) if (a[i + d]) seen.add(i + d);
  assert.equal(seen.size, a.filter(Boolean).length);
  for (const depth of [64, 72, 120]) {
    const { points } = mesh(a, depth);
    const bottom = new Set(
      points
        .filter((p) => !p[2])
        .map(([x, y]) => [x.toFixed(3), y.toFixed(3)].join()),
    );
    for (const [x, y, z] of points)
      if (z) {
        const s = depth / (depth + z);
        assert.ok(bottom.has([(x * s).toFixed(3), (y * s).toFixed(3)].join()));
      }
  }
});
test("housing dimensions and volume", () => {
  for (const depth of [64, 72, 120]) {
    const { points, faces } = mesh(null, depth);
    let volume = 0;
    for (let i = 0; i < faces.length; i += 3) {
      const [[a, b, c], [d, e, f], [g, h, j]] = faces
        .slice(i, i + 3)
        .map((k) => points[k]);
      volume +=
        (a * (e * j - f * h) + b * (f * g - d * j) + c * (d * h - e * g)) / 6;
    }
    const expected =
      (128 ** 2 - 5.6 ** 2) * 2.4 + (128 ** 2 - 123.2 ** 2) * depth;
    assert.ok(Math.abs(volume - expected) < 1);
  }
});
