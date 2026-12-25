import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Module from "manifold-3d";
import * as T from "three";
import { unzipSync } from "fflate";
import { readCover } from "../src/editor/front.ts";
import { cover as stored } from "../src/editor/fronts/wanted.ts";
import { front, joint, lid, plate } from "../src/editor/geometry.ts";
import {
  assembly,
  guide,
  partNames,
  wires,
  withPicture,
} from "../src/editor/model.ts";
import { frontLux } from "../src/editor/projection.ts";
import { frameSolids } from "../scripts/frame.ts";
import {
  direct,
  emit,
  install,
  random,
  readStl,
  readZip,
  tracer,
} from "./lightTrace.ts";

const cover = readCover(stored);
const wasm = await Module();
wasm.setup();
const solid = new wasm.Manifold(
  new wasm.Mesh({
    numProp: 3,
    vertProperties: new Float32Array(cover.position),
    triVerts: new Uint32Array(cover.index),
  }),
);
const section = new wasm.CrossSection(solid.slice(front.face / 2).toPolygons());
const blank = partNames.map(
  () => new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial()),
);

test("the cover is one closed print that only lacks the openings", async () => {
  assert.equal(solid.status(), "NoError");
  assert.equal(solid.decompose().length, 1);
  withPicture(blank, cover); // checks the mesh again
  const { openCover } = await frameSolids();
  const volume = openCover.volume() - solid.volume();
  // Everything taken away lies in the thin face, inside the picture.
  const area = 60 ** 2 * 4 - section.area();
  assert.ok(Math.abs(volume - area * front.face) < 1, `${volume} ${area}`);
  const { min, max } = solid.boundingBox();
  assert.deepEqual(
    [...min, ...max].map((v) => +v.toFixed(2)),
    [-60, -60, 0, 60, 60, plate + 10],
  );
});
test("the preview shows the openings of the print", () => {
  // The print lies on its face, so the picture is mirrored there.
  const shown = new wasm.CrossSection(
    cover.openings.map((loop) => loop.map(([x, y]) => [-x, y])),
  );
  const square = wasm.CrossSection.square([120, 120], true);
  const printed = square.subtract(section);
  assert.ok(printed.area() > 2000);
  assert.ok(printed.subtract(shown).area() < 0.1);
  assert.ok(shown.subtract(printed).area() < 0.1);
});
test("a 0.4 mm nozzle can print the picture, and it holds the LED", () => {
  const r = front.bar / 2 - 0.05;
  const lost = section.subtract(
    section.offset(-r, "Round", 2, 24).offset(r + 0.02, "Round", 2, 24),
  );
  // Only pointed tips are thinner than a line.
  const tips = lost.decompose().map((c) => c.area());
  assert.ok(Math.max(0, ...tips) < 0.1, `${Math.max(...tips)}`);
  // The middle reaches the ring by necks of at least 2 mm.
  const middle = section
    .offset(-1, "Round", 2, 24)
    .decompose()
    .find((c) => c.intersect(wasm.CrossSection.circle(1)).area() > 0)!;
  const { min, max } = middle.bounds();
  assert.ok(max[0] - min[0] > 110 && max[1] - min[1] > 110);
});
test("the paper and wires fit behind the picture", () => {
  const built = assembly(withPicture(blank, cover), 90, false);
  assert.equal(built.length, 6);
  const box = new T.Box3().setFromObject(built[1]);
  assert.ok(Math.abs(box.max.z - lid(90) - plate) < 1e-4);
  const inner = 58 - joint.clearance - joint.rimWidth;
  assert.ok(front.sheet.half < inner && front.sheet.half > front.half);
  // The card covers the opening of the ring and clears the wire holes.
  const { half, corner } = front.card;
  assert.ok(half > inner && half < 56.9);
  assert.ok((2 * half - corner) * Math.SQRT1_2 < 78.4 - 1 - 1);
  // The wires cross behind the paper, clear of it.
  for (const wire of wires(90, "left", true))
    assert.ok(
      new T.Box3().setFromObject(wire).max.z < lid(90) + plate - front.face - 2,
    );
});
test("the guide asks for paper only with a picture, and never for white filament", () => {
  const plain = guide(90, 730, "left"),
    picture = guide(90, 730, "left", true);
  assert.doesNotMatch(plain, /tracing paper|white card/i);
  assert.match(picture, /White card.* at least 113 mm square/);
  assert.match(picture, /Tracing paper, at least 106 mm square/);
  assert.match(picture, /Print everything in black/);
  assert.match(picture, /Fit the paper behind the picture/);
  for (const text of [plain, picture]) {
    assert.match(text, /Six printed parts/);
    assert.doesNotMatch(text, /[$`{}]|undefined|NaN/);
    assert.doesNotMatch(text, /white filament|filament change/);
    for (const section of text.split("## ").slice(1))
      (section.match(/^\d+(?=\. )/gm) ?? []).forEach((n, i) =>
        assert.equal(Number(n), i + 1),
      );
  }
});

test("the picture glows evenly and the shadow stays dark", (t) => {
  const zip = readFileSync("example/Castshade.zip");
  const { prints, height, corner, paper } = readZip(zip);
  assert.ok(paper);
  const print = readStl(unzipSync(zip)["Front cover.stl"]);
  assert.equal(print.length, 3 * cover.index.length);
  assert.ok(
    print.every(
      (v, i) =>
        Math.abs(v - cover.position[3 * cover.index[(i / 3) | 0] + (i % 3)]) <
        1e-4,
    ),
  );
  const depth = height + 9 + plate;
  const trace = tracer(install(prints, height, { corner }, paper));
  const lamp = { height: height - 0.15 },
    p = [0, 0, 0],
    rand = random(5);
  // White card on the wall plate and tracing paper on the cover. The rest is
  // black.
  const albedo = ([x, y, z]: number[]) =>
    z > 12.65 && z < 12.75 && Math.max(Math.abs(x), Math.abs(y)) < 56.5
      ? 0.8
      : Math.abs(depth - z - front.face - 0.05) < 0.005 &&
          Math.max(Math.abs(x), Math.abs(y)) < 53
        ? 0.3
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
      const r = k ? 10 * k : 4.55,
        a = 2 * Math.PI * rand();
      const x = r * Math.cos(a),
        y = r * Math.sin(a);
      if (Math.max(Math.abs(x), Math.abs(y)) > front.half) continue;
      sum += gather([x, y, depth - front.face - 0.06], [0, 0, -1]);
      n++;
    }
    return (sum / n) * 0.25 * 1e6; // 0.25 cd, in lux
  });
  t.diagnostic(`lux on the paper: ${rings.map((v) => v.toFixed(1)).join(" ")}`);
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
