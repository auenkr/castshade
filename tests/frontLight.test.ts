import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Module from "manifold-3d";
import * as T from "three";
import { ledPost, pictureCover } from "../src/editor/frame.ts";
import { relief as stored } from "../src/editor/fronts/wanted.ts";
import { front, lid, plate } from "../src/editor/geometry.ts";
import {
  guide,
  partNames,
  pictureNames,
  validateMesh,
  wires,
  withPicture,
  assembly,
} from "../src/editor/model.ts";
import { frontLux } from "../src/editor/projection.ts";
import { panelSolid, readRelief } from "../src/editor/relief.ts";
import {
  direct,
  emit,
  install,
  random,
  readZip,
  tracer,
} from "./lightTrace.ts";

const relief = readRelief(stored);
const panel = panelSolid(relief);
const wasm = await Module();
wasm.setup();
function solid(part: { position: number[]; index: number[] }) {
  const m = new wasm.Manifold(
    new wasm.Mesh({
      numProp: 3,
      vertProperties: new Float32Array(part.position),
      triVerts: new Uint32Array(part.index),
    }),
  );
  assert.equal(m.status(), "NoError");
  assert.equal(m.decompose().length, 1);
  assert.ok(m.volume() > 0);
  return m;
}
test("the panel is as thick as its picture asks for", () => {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(panel.position, 3));
  g.setIndex(panel.index);
  validateMesh(g); // one closed solid
  const mesh = new T.Mesh(g, new T.MeshBasicMaterial());
  const side = front.cells + 1,
    cell = (2 * front.half) / front.cells;
  const ray = new T.Raycaster(),
    rand = random(2);
  for (let k = 0; k < 60; k++) {
    // Columns run right and rows down, as seen from the room.
    const i = 1 + Math.floor(rand() * (side - 2)),
      j = 1 + Math.floor(rand() * (side - 2));
    const x = i * cell - front.half,
      y = front.half - j * cell;
    ray.set(new T.Vector3(x + 1e-4, y + 2e-4, 50), new T.Vector3(0, 0, -1));
    const top = 50 - ray.intersectObject(mesh)[0].distance;
    assert.ok(Math.abs(top - relief[j * side + i]) < 0.02, `${x},${y}: ${top}`);
  }
  assert.ok(
    relief.every((v) => v > front.thin - 0.01 && v < front.thick + 0.01),
  );
});
test("the panel and post fit the cover, and the ridges hold the panel", () => {
  const cover = solid(pictureCover);
  // The cover's own coordinates run inward from its outside face.
  const sheet = solid(panel).rotate([0, 180, 0]).translate([0, 0, front.back]);
  const post = solid(ledPost)
    .rotate([0, 180, 0])
    .translate([0, 0, plate + 7.4]);
  const shared = (a: typeof cover, b: typeof cover) => a.intersect(b).volume();
  assert.ok(shared(sheet, cover) < 1e-3);
  assert.ok(shared(post, cover) < 1e-3);
  assert.ok(shared(post, sheet) < 1e-3);
  for (const y of [-0.15, 0, 0.15]) {
    const moved = (z: number) => shared(sheet.translate([0, y, z]), cover);
    assert.ok(moved(0) < 1e-3);
    assert.ok(moved(0.3) > 1); // the ridges stop it on the way in
    assert.ok(moved(-0.1) > 50); // the lip stops it on the way out
  }
  // Pushed fully under one pair of ridges, the far edge has to squeeze past the
  // other pair by a tenth of a millimeter.
  const across = 2 * front.size + front.ridge.depth - 2 * 53.4;
  assert.ok(Math.abs(across - 0.1) < 1e-6);
});
test("the preview places the picture parts where they fit", () => {
  const blank = partNames.map(
    () => new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial()),
  );
  const built = assembly(withPicture(blank, relief), 90, false);
  const [sheet, post] = built
    .slice(6)
    .map((o) => new T.Box3().setFromObject(o));
  assert.deepEqual(
    built.slice(6).map((o) => o.name),
    pictureNames,
  );
  const face = lid(90) + plate;
  assert.ok(Math.abs(sheet.min.z - (face - front.back)) < 1e-4);
  assert.ok(sheet.max.z <= face); // nothing sticks out of the front
  assert.ok(Math.abs(post.min.z - 91.6) < 1e-4); // the seat of the LED board
  // The wires cross behind the panel, clear of it.
  for (const wire of wires(90, "left", true))
    assert.ok(new T.Box3().setFromObject(wire).max.z < sheet.min.z - 1);
});
test("the guide explains the picture parts only for a picture", () => {
  const plain = guide(90, 730, "left"),
    picture = guide(90, 730, "left", true);
  assert.doesNotMatch(plain, /white filament|filament change|front picture/);
  assert.match(picture, /turns white at a height of 2 mm/);
  assert.match(picture, /Eight printed parts/);
  assert.match(picture, /Fit the front picture/);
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
  assert.equal(prints["Front picture"].length, 3 * panel.index.length);
  assert.ok(
    prints["Front picture"].every(
      (v, i) =>
        Math.abs(v - panel.position[3 * panel.index[(i / 3) | 0] + (i % 3)]) <
        1e-4,
    ),
  );
  const depth = height + 9 + plate;
  const trace = tracer(install(prints, height, { corner }));
  const lamp = { height: height - 0.15 },
    p = [0, 0, 0],
    rand = random(5);
  // White above 2 mm on the wall plate and on the back of the panel.
  const albedo = ([x, y, z]: number[]) =>
    z >= 2 && z < 12.5 && Math.max(Math.abs(x), Math.abs(y)) < 57.95
      ? 0.65
      : Math.abs(depth - z - front.back) < 0.005 &&
          Math.max(Math.abs(x), Math.abs(y)) < front.size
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
  // Rings on the back of the picture, whose middle is in the shadow of the post.
  const rings = frontLux.slice(0, 8).map((_, k) => {
    let sum = 0,
      n = 0;
    while (n < 6000) {
      const r = k ? 10 * k : 4.05,
        a = 2 * Math.PI * rand();
      const x = r * Math.cos(a),
        y = r * Math.sin(a);
      if (Math.max(Math.abs(x), Math.abs(y)) > front.half) continue;
      sum += gather([x, y, depth - front.back - 0.01], [0, 0, -1]);
      n++;
    }
    return (sum / n) * 0.25 * 1e6; // 0.25 cd, in lux
  });
  t.diagnostic(
    `lux behind the picture: ${rings.map((v) => v.toFixed(1)).join(" ")}`,
  );
  rings.forEach((v, k) =>
    assert.ok(Math.abs(v - frontLux[k]) < 0.5, `${10 * k} mm: ${v}`),
  );
  for (const radius of [100, 150, 200, 280, 350]) {
    let sum = 0;
    for (let i = 0; i < 25000; i++) {
      const a = 2 * Math.PI * rand();
      const at = [radius * Math.cos(a), radius * Math.sin(a), 1e-3];
      sum += gather(at, [0, 0, 1]);
    }
    const stray = sum / 25000 / direct(lamp, radius, 0);
    t.diagnostic(`${radius} mm out: stray light ${(100 * stray).toFixed(2)}%`);
    assert.ok(stray < 0.02);
  }
});
