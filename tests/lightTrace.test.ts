import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { ledSpec } from "../src/editor/led.ts";
import { penumbra } from "../src/editor/lighting.ts";
import { excludedWidth, simulate } from "../src/editor/simulator.ts";
import {
  bounced,
  direct,
  install,
  random,
  readZip,
  tracer,
  visible,
} from "./lightTrace.ts";

const n = 96;
for (const [name, least] of [
  ["Castshade", 0.97],
  ["Throne", 0.95],
] as const)
  test(`${name}: light traced through the exported files matches the preview`, (t) => {
    const { prints, height, diameter } = readZip(
      readFileSync(`example/${name}.zip`),
    );
    const box = install(prints, height);
    // The app's own preview, averaged onto a coarse grid.
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(box, 3));
    const size = n * 16;
    const soft = penumbra(
      simulate([new T.Mesh(g)], height, diameter, size),
      height,
      diameter,
    );
    const preview = new Float32Array(n * n);
    soft.forEach((v, i) => {
      const cell = Math.floor(i / size / 16) * n + Math.floor((i % size) / 16);
      preview[cell] += (255 - v) / 255 / 256;
    });
    const at = (i: number) => [
      (((i % n) + 0.5) / n - 0.5) * diameter,
      (0.5 - (Math.floor(i / n) + 0.5) / n) * diameter,
    ];
    const usable = Array.from({ length: n * n }, (_, i) => {
      const [x, y] = at(i);
      return (
        Math.hypot(x, y) < 0.49 * diameter &&
        Math.max(Math.abs(x), Math.abs(y)) > excludedWidth(height) / 2 + 4
      );
    });
    const score = (a: Float32Array, b: Float32Array) => {
      let both = 0,
        either = 0;
      for (let i = 0; i < n * n; i++) {
        if (!usable[i]) continue;
        both += +(a[i] < 0.5 && b[i] < 0.5);
        either += +(a[i] < 0.5 || b[i] < 0.5);
      }
      return both / either;
    };
    const trace = tracer(box);
    const lens = height - ledSpec.lightCenter;
    const run = (z: number, x = 0) =>
      visible(trace, { height: z, x }, diameter, n, 64);
    const real = run(lens);
    const result = score(real, preview);
    t.diagnostic(`as designed ${(100 * result).toFixed(1)}%`);
    assert.ok(result > least);
    const invert = (a: Float32Array) => a.map((v) => 1 - v);
    const light = score(invert(real), invert(preview));
    t.diagnostic(`lit area ${(100 * light).toFixed(1)}%`);
    assert.ok(light > least);
    let difference = 0,
      cells = 0;
    for (let i = 0; i < n * n; i++)
      if (usable[i]) {
        difference += Math.abs(real[i] - preview[i]);
        cells++;
      }
    t.diagnostic(`mean difference ${((100 * difference) / cells).toFixed(1)}%`);
    assert.ok(difference / cells < 0.035);
    for (const [label, z, x] of [
      ["0.15 mm too close", lens - 0.15, 0],
      ["0.15 mm too far", lens + 0.15, 0],
      ["0.3 mm too far", lens + 0.3, 0],
      ["0.3 mm off center", lens, 0.3],
    ] as const) {
      const moved = score(run(z, x), preview);
      t.diagnostic(`${label} ${(100 * moved).toFixed(1)}%`);
      assert.ok(moved < result);
      if (x || z < lens) assert.ok(moved > 0.88);
    }
    // The check must notice an upside-down wall.
    const turned = preview.map((_, i) => preview[n * n - 1 - i]);
    assert.ok(score(real, turned) < 0.9);

    // Stray light in full shadow, relative to the lit wall at that point.
    const rand = random(3);
    const stray = (albedo: number) => {
      let sum = 0,
        count = 0;
      for (let i = 0; i < n * n; i += 11) {
        if (!usable[i] || real[i]) continue;
        const [x, y] = at(i);
        const lamp = { height: lens };
        sum +=
          bounced(trace, lamp, x, y, albedo, 400, rand) / direct(lamp, x, y);
        count++;
      }
      assert.ok(count > 40);
      return sum / count;
    };
    const black = stray(0.05),
      white = stray(0.8);
    t.diagnostic(
      `stray light: black ${(100 * black).toFixed(2)}%, white ${(100 * white).toFixed(1)}%`,
    );
    assert.ok(black < 0.005);
    assert.ok(white > 10 * black);
  });
