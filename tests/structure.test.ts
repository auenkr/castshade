import { test } from "node:test";
import assert from "node:assert/strict";
import { design, N, R, start, thickness } from "../src/editor/geometry.ts";
import { analyze } from "./structure.ts";

// A sparse stress test: with almost blank artwork, nothing but the braces and a few
// bridges joins the two ends of the tallest box.
test("braces alone keep the tallest box stiff under a 5 N push, pull or twist", (t) => {
  const art = new Uint8ClampedArray(N * N * 4).fill(255);
  for (let y = 250; y < 262; y++)
    art.fill(0, 4 * (y * N + 390), 4 * (y * N + 402));
  for (let i = 3; i < art.length; i += 4) art[i] = 255;
  const box = design(art, 128, false, 90, 750);
  for (const { name, travel, stress } of analyze(box, {
    R,
    thickness,
    start,
  })) {
    t.diagnostic(`${name}: ${travel.toFixed(3)} mm, ${stress.toFixed(1)} MPa`);
    assert.ok(travel < 1, name);
    assert.ok(stress < 15, name); // about a third of printed PLA strength
  }
});
