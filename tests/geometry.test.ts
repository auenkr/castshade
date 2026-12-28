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
  joint,
  lid,
  cols,
  connect,
  makePrintable,
  N,
} from "../src/editor/geometry.ts";
import { arm, cornerWay, corners, ledSpec } from "../src/editor/led.ts";
import { ledAssembly, parts, assembly, archive } from "../src/editor/model.ts";
const white = new Uint8ClampedArray(N * N * 4).fill(255);
test("reject uniform art, hidden art and dimensions outside the calibrated range", () => {
  for (const invert of [true, false])
    assert.throws(() => design(white, 128, invert, 72, 480));
  const center = white.slice();
  center.fill(0, 4 * ((N * N) / 2 + N / 2), 4 * ((N * N) / 2 + N / 2 + 1));
  assert.throws(() => design(center, 128, false, 72, 480));
  assert.throws(() => design(white, 128, false, 20, 20));
});
test("join diagonal contacts and both end bands without wrapping across edges", () => {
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
test("cuts stay printable on the fine grid", () => {
  const cells = new Uint8Array(cols * 60);
  cells.fill(1, 0, cols);
  cells.fill(1, -cols);
  const block = (x: number, y: number, w: number, h: number, value = 1) => {
    for (let v = y; v < y + h; v++)
      cells.fill(value, v * cols + x, v * cols + x + w);
  };
  block(50, 0, 1, 60); // a line thinner than a nozzle
  block(100, 0, 40, 60);
  block(120, 10, 1, 30, 0); // a slit too narrow to print
  block(130, 10, 2, 30, 0); // the narrowest slit that stays
  block(200, 30, 1, 1); // a loose speck
  makePrintable(cells);
  const row = (x: number, w: number) =>
    Array.from(cells.subarray(30 * cols + x, 30 * cols + x + w)).join("");
  assert.equal(row(47, 7), "0001100");
  assert.equal(row(118, 5), "11111");
  assert.equal(row(128, 6), "110011");
  assert.equal(row(198, 5), "00000");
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
    for (const diameter of [320, 640, 900]) {
      const d = design(art, 128, false, height, diameter);
      assert.equal(lit(d, -0.16 * diameter, 0.25 * diameter), false);
      assert.equal(lit(d, 0.16 * diameter, 0.25 * diameter), true);
      assert.equal(lit(d, 0.25 * diameter, -0.12 * diameter), false);
      assert.equal(lit(d, 0.25 * diameter, 0.12 * diameter), true);
      const objects = assembly(parts(d), height, false, "bottom left");
      const bounds = objects.map((obj) => new T.Box3().setFromObject(obj));
      const near = (v: number, w: number) => assert.ok(Math.abs(v - w) < 1e-4);
      near(bounds[1].min.z, lid(height) - joint.rimHeight);
      near(bounds[1].max.z, lid(height) + plate);
      for (const box of bounds.slice(2, 6)) {
        near(box.min.z, plate + joint.end);
        near(box.max.z, lid(height) - joint.end);
        assert.ok(box.min.x >= -outer - 0.0001 && box.max.y <= outer + 0.0001);
      }
    }
});
test("ray tracing exported STLs agrees with wall preview through all four sides", () => {
  const d = design(art, 128, false, 72, 480);
  const items = parts(d);
  const files = unzipSync(archive(items, ""));
  assert.equal(Object.keys(files).length, 9);
  const template = new TextDecoder().decode(files["Wall template.svg"]);
  assert.match(template, /width="140mm" height="160mm"/);
  assert.match(template, /translate\(-32 0\)/);
  assert.match(template, /translate\(32 0\)/);
  for (const obj of items)
    obj.geometry = new STLLoader().parse(
      new Uint8Array(files[obj.name + ".stl"]).buffer,
    );
  const objects = assembly(items, d.height, false, "top left");
  const predicted = simulate(objects, d.height, d.diameter);
  const ray = new T.Raycaster();
  ray.ray.origin.set(0, 0, d.height);
  let count = 0;
  for (let i = -12; i <= 12; i++)
    for (let j = -12; j <= 12; j++) {
      const u = N / 2 + i * 32,
        v = N / 2 - j * 32 - 2;
      const x = ((u + 0.5 - N / 2) * d.diameter) / N,
        y = ((N / 2 - v - 0.5) * d.diameter) / N;
      if (Math.max(Math.abs(x), Math.abs(y)) < outer) continue;
      ray.ray.direction.set(x, y, -d.height);
      ray.far = ray.ray.direction.length();
      ray.ray.direction.normalize();
      const hits = ray.intersectObjects(objects, false);
      assert.equal(
        hits.length === 0,
        !predicted[v * N + u],
        `ray at ${x},${y}`,
      );
      count++;
    }
  assert.equal(count, 576);
});

import { simulate, compare, darkCorner } from "../src/editor/simulator.ts";
import {
  mergeGeometries,
  mergeVertices,
} from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { validateMesh } from "../src/editor/model.ts";

test("reject corrupt print meshes", () => {
  const g = new T.BoxGeometry();
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  const closed = mergeVertices(g);
  validateMesh(closed);
  assert.throws(
    () =>
      validateMesh(
        mergeGeometries([closed, closed.clone().translate(5, 0, 0)]),
      ),
    /Disconnected/,
  );
  const faces = Array.from(closed.index!.array);
  for (const broken of [
    faces.slice(3),
    [...faces, ...faces.slice(0, 3)],
    faces.slice().reverse(),
    [0, 0, 0, ...faces],
  ]) {
    assert.throws(() => validateMesh(closed.clone().setIndex(broken)));
  }
});
test("reloaded STL shadows reproduce the selected pixels and detect a rotated assembly", (t) => {
  for (const [height, diameter, invert] of [
    [60, 320, false],
    [72, 480, false],
    [90, 640, true],
  ] as const) {
    const items = parts(design(art, 128, invert, height, diameter));
    const files = unzipSync(archive(items, ""));
    for (const obj of items) {
      const g = new STLLoader().parse(
        new Uint8Array(files[obj.name + ".stl"]).buffer,
      );
      g.deleteAttribute("normal");
      validateMesh(mergeVertices(g));
      obj.geometry = g;
    }
    // As in the app, the arm stands where its shadow shows least.
    const sides = assembly(items, height, false, "bottom left").slice(0, 6);
    const bare = simulate(sides, height, diameter);
    const { corner } = darkCorner(bare, height, diameter);
    const alone = compare(bare, art, 128, invert, height, diameter);
    const built = assembly(items, height, false, corner);
    const mask = simulate(built, height, diameter);
    const { overlap, recall } = compare(
      mask,
      art,
      128,
      invert,
      height,
      diameter,
    );
    t.diagnostic(
      `${height} mm, Ø${diameter} mm, invert=${invert}, IoU=${overlap.toFixed(3)} (${alone.overlap.toFixed(3)} without the arm), recall=${recall.toFixed(3)}`,
    );
    // Braces cost thin artwork like this more than a solid figure.
    assert.ok(alone.overlap > 0.65);
    // So does the arm, by a few percent of this small dark area.
    assert.ok(alone.overlap - overlap < 0.05);
    assert.ok(recall > 0.93);
    if (!invert) {
      const rotated = assembly(
        [0, 1, 3, 4, 5, 2, 6].map((i) => items[i]),
        height,
        false,
        corner,
      );
      const wrong = compare(
        simulate(rotated, height, diameter),
        art,
        128,
        invert,
        height,
        diameter,
      );
      assert.ok(
        wrong.overlap < 0.3,
        "misplaced panels must fail image comparison",
      );
    }
  }
});

import { projectionLimits } from "../src/editor/geometry.ts";
import { projectionIssue } from "../src/editor/validation.ts";
test("physical limits tighten only when the box can obscure the whole silhouette", () => {
  const small = white.slice();
  for (let y = 340; y < 460; y++)
    for (let x = 280; x < 520; x++) {
      const i = (y * N + x) * 4;
      small.fill(0, i, i + 3);
    }
  assert.deepEqual(projectionLimits(small, 128, false, 72, 480), {
    minDiameter: 48,
    minHeight: 70,
  });
  assert.deepEqual(projectionLimits(small, 128, false, 72, 430), {
    minDiameter: 48,
    minHeight: 134,
  });
  assert.throws(() => design(small, 128, false, 72, 410), /No contrast/);
  assert.throws(() => design(small, 128, false, 68, 430), /No contrast/);
  assert.deepEqual(projectionLimits(art, 128, false, 72, 480), {
    minDiameter: 32,
    minHeight: 60,
  });
});
test("mesh diagnostics do not leak triangle numbers into the editor", () => {
  const msg = projectionIssue(
    new Error("Degenerate face [305,303,302,20.60009765625]"),
  );
  assert.doesNotMatch(msg, /Degenerate|305|20\.60/);
  assert.match(msg, /scale/);
});

test("compact box fits the projected circle and keeps all but the arm out of the light", () => {
  const d = design(art, 128, false, 72, 750);
  const components = assembly(parts(d), 72, false, corners[0]);
  const bounds = new T.Box3();
  components.forEach((o) => bounds.expandByObject(o));
  const size = bounds.getSize(new T.Vector3());
  assert.ok(Math.abs(size.x - 120) < 1e-4);
  assert.ok(Math.abs(size.y - 120) < 1e-4);
  assert.ok(Math.abs(size.z - 83.4) < 1e-4);
  assert.ok(Math.abs(size.x / d.diameter - 0.16) < 1e-6);
  const electronics = ledAssembly(d.height, "#fff", corners[0]);
  const lens = new T.Box3().setFromObject(electronics.getObjectByName("LED")!);
  const board = new T.Box3().setFromObject(
    electronics.getObjectByName("Carrier")!,
  );
  const front = d.height - ledSpec.lightCenter;
  assert.ok(Math.abs(lens.min.z - front) < 1e-9);
  // The carrier rests on the pad of the arm, around the hole for its contacts.
  // Behind the pad, the tab ends just short of the cover.
  const way = cornerWay(corners[0]).map((v) => v * Math.SQRT1_2);
  const up = (u: number, w: number, z: number, part: number) =>
    new T.Raycaster(
      new T.Vector3(way[0] * u - way[1] * w, way[1] * u + way[0] * w, z),
      new T.Vector3(0, 0, 1),
    ).intersectObject(components[part], false)[0].point.z;
  const seat = board.max.z;
  assert.ok(Math.abs(up(0, 3.6, seat - 0.5, 6) - seat) < 1e-4);
  assert.ok(Math.abs(up(4, 0.7, seat - 0.5, 6) - seat) < 1e-4);
  assert.ok(Math.abs(up(0, 0, seat - 0.5, 6) - seat - arm.bore) < 1e-4);
  const end = seat + arm.depth + arm.tab.length;
  assert.ok(Math.abs(up(0.2, 0.3, end + 0.01, 1) - lid(d.height)) < 1e-4);
  assert.ok(lid(d.height) - end > 0.2);
  // Only the arm may stand in the light: with the front cover, the LED and its
  // wires in place, the shadow stays the same in every corner.
  const shell = [components[0], ...components.slice(2, 6)];
  const bare = simulate(shell, d.height, d.diameter);
  for (const corner of corners) {
    const leg = assembly(parts(d), 72, false, corner)[6];
    const shadow = simulate([...shell, leg], d.height, d.diameter);
    const complete = simulate(
      [
        ...shell,
        components[1],
        leg,
        ...ledAssembly(d.height, "#fff", corner).children.filter(
          (m) => m instanceof T.Mesh,
        ),
      ],
      d.height,
      d.diameter,
    );
    assert.deepEqual(complete, shadow);
    // The arm darkens one narrow wedge toward its corner and nothing else.
    const [sx, sy] = cornerWay(corner);
    let stripe = 0;
    shadow.forEach((v, i) => {
      if (v === bare[i]) return;
      stripe++;
      const x = (i % N) + 0.5 - N / 2,
        y = N / 2 - Math.floor(i / N) - 0.5;
      const along = (sx * x + sy * y) * Math.SQRT1_2,
        across = (sx * y - sy * x) * Math.SQRT1_2;
      assert.ok(along > 0);
      assert.ok(Math.abs(across) < along * (arm.width / 2 / arm.near) + 1);
    });
    assert.ok(stripe > 100);
  }
});
