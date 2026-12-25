import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { ledSpec, wallLux } from "../src/editor/led.ts";
import { lightLevel, penumbra, shade } from "../src/editor/lighting.ts";
import { excludedWidth, HD, simulate } from "../src/editor/simulator.ts";
import {
  bounced,
  direct,
  emit,
  install,
  random,
  readZip,
  tracer,
  visible,
} from "./lightTrace.ts";

const n = 96;
for (const [name, least] of [
  ["Castshade", 0.97],
  ["Loki", 0.95],
] as const)
  test(`${name}: light traced through the exported files matches the preview`, (t) => {
    const {
      prints,
      height,
      diameter,
      corner: side,
      paper,
    } = readZip(readFileSync(`example/${name}.zip`));
    const box = install(prints, height, { corner: side }, paper);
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
    // What the screen shows, against the traced light with the same exposure.
    // This includes the edge of the circle and the corners of the image.
    const opacity = shade(soft, height, diameter);
    const shown = new Float32Array(n * n);
    opacity.forEach((v, i) => {
      const x = (i % size) + 0.5 - size / 2,
        y = Math.floor(i / size) + 0.5 - size / 2;
      const cell = Math.floor(i / size / 16) * n + Math.floor((i % size) / 16);
      shown[cell] +=
        ((1 - v / 255) *
          lightLevel((2 * Math.hypot(x, y)) / size, height, diameter)) /
        256;
    });
    let brightness = 0,
      compared = 0;
    const edge = [0, 0];
    for (let i = 0; i < n * n; i++) {
      const [x, y] = at(i),
        distance = Math.hypot(x, y);
      if (Math.max(Math.abs(x), Math.abs(y)) < excludedWidth(height) / 2 + 4)
        continue;
      const traced = Math.sqrt(
        1 - Math.exp(-0.17 * wallLux(distance, height) * real[i]),
      );
      const error = Math.abs(traced - shown[i]);
      brightness += error;
      compared++;
      if (Math.abs((2 * distance) / diameter - 0.95) < 0.15) {
        edge[0] += error;
        edge[1]++;
      }
    }
    t.diagnostic(
      `displayed brightness differs by ${((100 * brightness) / compared).toFixed(1)}%, near the edge ${((100 * edge[0]) / edge[1]).toFixed(1)}% of full scale`,
    );
    assert.ok(brightness / compared < 0.025);
    assert.ok(edge[0] / edge[1] < 0.025);

    // The corner joints must not leak a line of light past the picture.
    const p = [0, 0, 0],
      corner = random(9);
    let leaked = 0,
      rays = 0;
    for (const [sx, sy] of [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ])
      for (let k = 0; k < 60; k++)
        for (let j = -12; j <= 12; j++) {
          const far = diameter * (0.53 + k * 0.02);
          const x = (sx * far) / Math.SQRT2 + sy * j,
            y = (sy * far) / Math.SQRT2 - sx * j;
          for (let s = 0; s < 8; s++) {
            emit({ height: lens }, x, y, 0, corner, p);
            rays++;
            if (
              trace(x, y, 0, p[0] - x, p[1] - y, p[2], 0.999999, true)
                .triangle < 0
            )
              leaked++;
          }
        }
    t.diagnostic(`corner leak ${((100 * leaked) / rays).toFixed(2)}%`);
    assert.ok(leaked / rays < 0.002);

    // Around the box, between it and the picture, the wall must be fully dark.
    // Look closely at the corners, where the sides and rings meet.
    let bright = 0,
      worst = 0;
    const inner = 60.2,
      // The picture's own edge is soft here: the lens is up to 1.1 mm wide and
      // 0.5 mm deep, which blurs the edge by up to 0.35 mm on the wall.
      outer = excludedWidth(height) / 2 - 0.4;
    for (let side = 0; side < 4; side++)
      for (let r = inner; r < outer; r += 0.05)
        for (let k = -40; k <= 40; k++) {
          // Fine steps within 1 mm of the corner, then along the edge.
          const along = Math.abs(k) <= 20 ? r - Math.abs(k) / 20 : (r * k) / 41;
          const swap = k < 0;
          const u = swap ? along : r,
            v = swap ? r : along;
          const [x, y] = [
            [u, v],
            [-v, u],
            [-u, -v],
            [v, -u],
          ][side];
          let seen = 0;
          for (let s = 0; s < 16; s++) {
            emit({ height: lens }, x, y, 0, corner, p);
            if (
              trace(x, y, 0, p[0] - x, p[1] - y, p[2], 0.999999, true)
                .triangle < 0
            )
              seen++;
          }
          bright += +(seen > 0);
          worst = Math.max(worst, seen / 16);
        }
    t.diagnostic(
      `beside the box: ${bright} lit points, brightest ${(100 * worst).toFixed(0)}%`,
    );
    assert.equal(bright, 0);

    // The hidden wires cast a thin line. Measure its middle where the wall would
    // be fully lit, and check that the app's own preview shows the same.
    const bare = tracer(install(prints, height, undefined, paper));
    const beside = tracer(
      install(prints, height, { corner: side, beside: true }, paper),
    );
    // The line is too thin for the coarser copy used above.
    const sharp = penumbra(
      simulate([new T.Mesh(g)], height, diameter, HD),
      height,
      diameter,
    );
    const line = [0, 0, 0];
    let points = 0;
    for (let r = 100; r < 0.47 * diameter; r += 0.5) {
      const x = (side === "left" ? -r : r) * Math.SQRT1_2,
        y = -r * Math.SQRT1_2;
      const share = (t: typeof trace) => {
        const rand = random(7);
        let seen = 0;
        for (let s = 0; s < 256; s++) {
          emit({ height: lens }, x, y, 0, rand, p);
          seen += +(
            t(x, y, 0, p[0] - x, p[1] - y, p[2], 0.999999, true).triangle < 0
          );
        }
        return seen / 256;
      };
      if (share(bare) < 1) continue;
      points++;
      const col = Math.floor((x / diameter + 0.5) * HD),
        row = Math.floor((0.5 - y / diameter) * HD);
      line[0] += 1 - share(trace);
      line[1] += sharp[row * HD + col] / 255;
      line[2] += 1 - share(beside);
    }
    if (points < 20)
      t.diagnostic(`the wires in the ${side} corner stay in the shadow`);
    else {
      const [traced, shown, loose] = line.map((v) => v / points);
      t.diagnostic(
        `the wires in the ${side} corner block ${(100 * traced).toFixed(0)}% of the light, ${(100 * shown).toFixed(0)}% in the preview, ${(100 * loose).toFixed(0)}% side by side`,
      );
      // The preview also scatters light 0.65 mm in the wall surface, which the
      // tracer leaves out. That spreads the same line wider and paler.
      assert.ok(traced < 0.35 && Math.abs(traced - shown) < 0.12);
    }

    // The datasheet does not say where the light leaves the lens. This is the
    // worst case, with all of it from the front face.
    const flat = score(
      visible(trace, { height: lens, flat: true }, diameter, n, 64),
      preview,
    );
    t.diagnostic(`front face only ${(100 * flat).toFixed(1)}%`);
    assert.ok(flat > 0.9);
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
