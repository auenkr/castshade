import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { buildFrame, readPicture } from "../scripts/frame.ts";
import { cover } from "../src/editor/fronts/wanted.ts";
import { front, plate } from "../src/editor/geometry.ts";
import { coverMesh, guide } from "../src/editor/model.ts";
import { frontLux } from "../src/editor/projection.ts";
import {
  direct,
  emit,
  install,
  random,
  readZip,
  tracer,
  type Triangles,
} from "./lightTrace.ts";

const flat = (mesh: typeof cover): Triangles =>
  Float64Array.from(
    mesh.index.flatMap((i) => mesh.position.slice(3 * i, 3 * i + 3)),
  );
test("the picture cover matches its generator and its drawing", async () => {
  const [, , built] = await buildFrame(["wanted"]);
  assert.deepEqual(built, cover);
  const mesh = coverMesh(cover); // checks that it is one closed solid
  // Look straight down on the inside: white shows exactly where the SVG glows.
  const loops = await readPicture("wanted");
  const inside = (x: number, y: number) =>
    loops.reduce((odd, loop) => {
      for (let i = 0; i < loop.length; i++) {
        const [ax, ay] = loop[i],
          [bx, by] = loop[(i + 1) % loop.length];
        if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax))
          odd = !odd;
      }
      return odd;
    }, false);
  const ray = new T.Raycaster(),
    rand = random(2);
  let glowing = 0;
  for (let i = 0; i < 400; i++) {
    const x = (rand() - 0.5) * 2 * front.half,
      y = (rand() - 0.5) * 2 * front.half;
    ray.set(new T.Vector3(x, y, 50), new T.Vector3(0, 0, -1));
    const top = 50 - ray.intersectObject(mesh)[0].distance;
    const lit = inside(x, y);
    glowing += +lit;
    if (Math.hypot(x, y) < 4.1) {
      assert.ok(!lit); // the post stands on black
      continue;
    }
    const expected = front.skin + (lit ? 0 : front.black);
    assert.ok(Math.abs(top - expected) < 0.01, `${x},${y}: ${top}`);
  }
  assert.ok(glowing > 200 && glowing < 340);
});
test("the guide explains the filament changes only for a picture", () => {
  const plain = guide(90, 730, "left"),
    picture = guide(90, 730, "left", true);
  assert.doesNotMatch(plain, /white filament|filament change/);
  assert.match(picture, /turns white at a height of 2 mm/);
  assert.match(picture, /turns black at 0\.64 mm/);
  for (const text of [plain, picture])
    for (const section of text.split("## ").slice(1))
      (section.match(/^\d+(?=\. )/gm) ?? []).forEach((n, i) =>
        assert.equal(Number(n), i + 1),
      );
});

test("the picture glows evenly and the shadow stays dark", (t) => {
  const { prints, height, corner } = readZip(
    readFileSync("example/Castshade.zip"),
  );
  const expected = flat(cover);
  assert.equal(prints["Front cover"].length, expected.length);
  assert.ok(
    prints["Front cover"].every((v, i) => Math.abs(v - expected[i]) < 1e-4),
  );
  const depth = height + 9 + plate;
  const trace = tracer(install(prints, height, { corner }));
  const lamp = { height: height - 0.15 },
    p = [0, 0, 0],
    rand = random(5);
  // White above 2 mm on the wall plate and in the skin of the cover.
  const albedo = ([x, y, z]: number[]) =>
    z >= 2 && z < 12.5 && Math.max(Math.abs(x), Math.abs(y)) < 57.95
      ? 0.65
      : depth - z < front.skin + 0.005
        ? 0.7
        : 0.05;
  // Bounced light per unit of candela/mm² that reaches a surface at `o`.
  function gather(o: number[], m: number[]) {
    let sum = 0,
      weight = 1;
    for (let bounce = 0; bounce < 5; bounce++) {
      const w = 2 * rand() - 1,
        f = 2 * Math.PI * rand(),
        g = Math.sqrt(1 - w * w);
      let d = [m[0] + g * Math.cos(f), m[1] + g * Math.sin(f), m[2] + w];
      const e = Math.hypot(...d);
      d = d.map((v) => v / e);
      const hit = trace(o[0], o[1], o[2], d[0], d[1], d[2], 1e4, false);
      if (hit.triangle < 0) break;
      const length = Math.hypot(...hit.normal);
      m = hit.normal.map((v) => v / length);
      if (m[0] * d[0] + m[1] * d[1] + m[2] * d[2] > 0) m = m.map((v) => -v);
      o = o.map((v, i) => v + d[i] * hit.t + m[i] * 1e-4);
      if (o[2] <= 0) break;
      weight *= albedo(o);
      if (o[2] >= lamp.height) continue;
      const strength = emit(lamp, o[0], o[1], o[2], rand, p);
      const l = [p[0] - o[0], p[1] - o[1], p[2] - o[2]],
        r = Math.hypot(...l);
      const c = (l[0] * m[0] + l[1] * m[1] + l[2] * m[2]) / r;
      if (
        c > 0 &&
        trace(o[0], o[1], o[2], l[0], l[1], l[2], 0.99999, true).triangle < 0
      )
        sum += (weight * strength * c) / (r * r);
    }
    return sum;
  }
  // Open spots of the picture, as seen from the room: a cheek and the corners.
  const behind = (x: number, y: number) => {
    let sum = 0;
    for (let i = 0; i < 4000; i++)
      sum += gather([x, y, depth - front.skin - 0.01], [0, 0, -1]);
    return (sum / 4000) * 0.25 * 1e6; // 0.25 cd, in lux
  };
  const cheek = behind(8, -14);
  const corners = [-1, 1].flatMap((x) =>
    [-1, 1].map((y) => behind(51.5 * x, 51.5 * y)),
  );
  t.diagnostic(
    `lux behind the picture: cheek ${cheek.toFixed(1)}, corners ${corners.map((v) => v.toFixed(1)).join(" ")}`,
  );
  assert.ok(Math.abs(cheek - frontLux.center) < 0.7);
  for (const v of corners) assert.ok(Math.abs(v - frontLux.corner) < 0.7);
  for (const radius of [100, 150, 200, 280, 350]) {
    let sum = 0;
    for (let i = 0; i < 25000; i++) {
      const a = 2 * Math.PI * rand();
      const at = [radius * Math.cos(a), radius * Math.sin(a), 1e-3];
      sum += gather(at, [0, 0, 1]);
    }
    const stray = sum / 25000 / direct(lamp, radius, 0);
    t.diagnostic(`${radius} mm out: stray light ${(100 * stray).toFixed(2)}%`);
    assert.ok(stray < 0.013);
  }
});
