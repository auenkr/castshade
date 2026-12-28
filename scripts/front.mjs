// Turns a picture into the openings of a front cover for black filament. Dark
// areas and ink lines let the light out, and everything else stays solid. Run
// `node scripts/front.mjs <name> <image> [x y size]`, where the last three
// choose a square of the image in pixels. The ring for the LED arm sits
// behind the middle, so put a light spot there. Environment variables: LEVEL is the tone
// from 0 to 1 below which an area is dark, LINE is how much darker than its
// surroundings a line must be, HOLD lists spots to keep solid as x,y,radius in
// mm from the middle, and SVG saves a drawing of the result.
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { format } from "prettier";
import { front } from "../src/editor/geometry.ts";
import { frameSolids, readMesh } from "./frame.ts";

const [name, file, ...crop] = process.argv.slice(2);
const { LEVEL = "0.3", LINE = "0.07", HOLD = "", SVG } = process.env;
const side = 512;
const browser = await chromium.launch();
const page = await browser.newPage();
const [sharp, soft] = await page.evaluate(
  async ({ data, crop, side }) => {
    const image = await createImageBitmap(
      await (await fetch("data:;base64," + data)).blob(),
    );
    const [x, y, size] = crop.length
      ? crop
      : [0, 0, Math.min(image.width, image.height)];
    return [0.8, 7].map((blur) => {
      const c = new OffscreenCanvas(side, side);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, side, side);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, x, y, size, size, 0, 0, side, side);
      // Repeat the edge outward, so that the blur does not darken it.
      const pad = 24,
        wide = new OffscreenCanvas(side + 2 * pad, side + 2 * pad);
      const w = wide.getContext("2d");
      w.drawImage(c, 0, 0, side + 2 * pad, side + 2 * pad);
      w.drawImage(c, pad, pad);
      ctx.filter = `blur(${blur}px)`;
      ctx.drawImage(wide, -pad, -pad);
      const { data } = ctx.getImageData(0, 0, side, side);
      return Array.from(
        { length: side * side },
        (_, i) =>
          (0.2126 * data[4 * i] +
            0.7152 * data[4 * i + 1] +
            0.0722 * data[4 * i + 2]) /
          255,
      );
    });
  },
  {
    data: (await readFile(file)).toString("base64"),
    crop: crop.map(Number),
    side,
  },
);
await browser.close();
// Positive where light should pass.
const ink = sharp.map((v, i) => Math.max(LEVEL - v, soft[i] - v - LINE));

const { wasm, openCover } = await frameSolids();
const { CrossSection } = wasm;
const { half, bar, gap, hub } = front;
// Outline of the positive cells, by marching squares.
function trace(field) {
  const at = (i, j) =>
    i < 0 || j < 0 || i >= side || j >= side ? -1 : field[j * side + i];
  const next = new Map(),
    points = new Map();
  const mm = (v) => ((v + 0.5) / side) * 2 * half - half;
  const cut = (i, j, u, v) => {
    const a = at(i, j),
      t = a / (a - at(u, v));
    const id = `${Math.min(i, u)},${Math.min(j, v)},${i === u}`;
    points.set(id, [mm(i + t * (u - i)), -mm(j + t * (v - j))]);
    return id;
  };
  for (let j = -1; j < side; j++)
    for (let i = -1; i < side; i++) {
      const corners = [
        [i, j],
        [i + 1, j],
        [i + 1, j + 1],
        [i, j + 1],
      ];
      // Each run of positive corners starts and ends on an edge of the cell.
      const starts = [],
        ends = [];
      corners.forEach((p, k) => {
        const q = corners[(k + 1) % 4],
          a = at(...p) > 0;
        if (a !== at(...q) > 0) (a ? ends : starts).push([k, cut(...p, ...q)]);
      });
      for (const [k, from] of starts) {
        const [[, to]] = ends.toSorted(
          ([a], [b]) => ((a - k + 4) % 4) - ((b - k + 4) % 4),
        );
        next.set(from, to);
      }
    }
  const loops = [];
  while (next.size) {
    const loop = [];
    for (let id = next.keys().next().value; next.has(id);) {
      loop.push(points.get(id));
      const to = next.get(id);
      next.delete(id);
      id = to;
    }
    loops.push(loop);
  }
  return new CrossSection(loops);
}
const rect = (x0, y0, x1, y1) =>
  CrossSection.square([x1 - x0, y1 - y0]).translate([x0, y0]);
const grow = (c, r) => c.offset(r, "Round", 2, 24);
const largerThan = (c, area) =>
  CrossSection.union(c.decompose().filter((p) => p.area() > area));
const square = rect(-half, -half, half, half);
// Drop specks, widen lines that a 0.4 mm nozzle would close, and drop slivers
// of plastic and light.
const traced = trace(ink);
let open = grow(
  largerThan(process.env.SUPPORT ? traced.simplify(0.07) : traced, 0.35),
  0.12,
);
open = square.subtract(grow(grow(square.subtract(open), -bar / 2), bar / 2));
open = grow(grow(open, -gap / 2), gap / 2).intersect(square);
const holds = HOLD.split(" ")
  .filter(Boolean)
  .map((v) => v.split(",").map(Number));
open = largerThan(
  open.subtract(
    CrossSection.union(
      [[0, 0, hub], ...holds].map(([x, y, r]) =>
        CrossSection.circle(r, 64).translate([x, y]),
      ),
    ),
  ),
  0.8,
);
// Everything solid must hang together. Fill in the shortest bridges from each
// loose piece to the rest, or leave it out if it is tiny.
const frame = rect(-half - 1, -half - 1, half + 1, half + 1);
if (process.env.SUPPORT) {
  const span = Math.SQRT2 * half + 1;
  const rib = rect(-span, -1.3, span, 1.3);
  open = open.simplify(0.025);
  const choices = Array.from({ length: 36 }, (_, angle) =>
    rib.rotate(angle * 5),
  );
  const scored = choices.map((shape) => ({
    shape,
    cost: open.intersect(shape).area(),
  }));
  open = open.subtract(
    scored.sort((left, right) => left.cost - right.cost)[0].shape,
  );
}
const outline = (c) =>
  c.toPolygons().flatMap((loop) =>
    loop.flatMap(([x, y], i) => {
      const [u, v] = loop[(i + 1) % loop.length];
      const n = Math.ceil(Math.hypot(u - x, v - y) / 0.2);
      return Array.from({ length: n }, (_, k) => [
        x + (k / n) * (u - x),
        y + (k / n) * (v - y),
      ]);
    }),
  );
for (;;) {
  const [main, ...loose] = frame
    .subtract(open)
    .decompose()
    .sort((a, b) => b.area() - a.area());
  if (!loose.length) break;
  const rest = outline(main).sort((left, right) => left[0] - right[0]);
  const bridges = [],
    specks = [];
  for (const piece of loose) {
    if (piece.area() < 0.8) {
      specks.push(piece.offset(0.02, "Miter"));
      continue;
    }
    const { min, max } = piece.bounds(),
      middle = (min[1] + max[1]) / 2;
    const points = outline(piece);
    // Hold larger pieces at the top and at the bottom.
    const groups =
      piece.area() < 4
        ? [points]
        : [
            points.filter(([, y]) => y > middle),
            points.filter(([, y]) => y <= middle),
          ];
    for (const group of groups) {
      let best = [Infinity];
      for (const [x, y] of group) {
        const radius = Math.sqrt(best[0]);
        let start = 0,
          end = rest.length;
        while (start < end) {
          const middle = (start + end) >>> 1;
          if (rest[middle][0] < x - radius) start = middle + 1;
          else end = middle;
        }
        for (let point = start; point < rest.length; point++) {
          const [u, v] = rest[point];
          if (u > x + radius) break;
          const d = (u - x) ** 2 + (v - y) ** 2;
          if (d < best[0]) best = [d, x, y, u, v];
        }
      }
      const [d, x, y, u, v] = best;
      bridges.push(
        rect(-0.6, -front.bridge / 2, Math.sqrt(d) + 0.6, front.bridge / 2)
          .rotate((Math.atan2(v - y, u - x) * 180) / Math.PI)
          .translate([x, y]),
      );
    }
  }
  if (specks.length) open = open.add(CrossSection.union(specks));
  if (bridges.length) open = open.subtract(CrossSection.union(bridges));
}
open = largerThan(open, 0.6).simplify(0.03);
if (process.env.SUPPORT) {
  const snap = (value) => Math.round(value / front.unit) * front.unit;
  open = new CrossSection(
    open.toPolygons().map((loop) => loop.map((point) => point.map(snap))),
  ).simplify(0.004);
}
const loops = open.toPolygons();
// The solid area that hangs on to the middle by necks of at least this width.
for (const neck of [1, 2, 3]) {
  const piece = frame
    .subtract(open)
    .offset(-neck / 2, "Round", 2, 24)
    .decompose()
    .find((p) => p.intersect(CrossSection.circle(1)).area() > 0);
  const reaches = piece.bounds().max[0] > half - 1;
  console.log(
    `${neck} mm: ${piece.area().toFixed(0)} mm², ${reaches ? "reaches" : "does not reach"} the edge`,
  );
}
console.log(
  `${loops.length} outlines, ${loops.flat().length} points, ${((100 * open.area()) / square.area()).toFixed(0)}% open`,
);
if (SVG)
  await writeFile(
    SVG,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-60 -60 120 120" width="900" height="900"><rect x="-60" y="-60" width="120" height="120" fill="#1b1a1c"/><path fill="#61ee7e" d="${loops.map((l) => "M" + l.map(([x, y]) => `${x.toFixed(2)} ${(-y).toFixed(2)}`).join("L") + "Z").join("")}"/></svg>`,
  );

// The cover lies on its outside face, so the picture is mirrored.
const { position, index } = readMesh(
  openCover.subtract(
    open
      .mirror([1, 0])
      .extrude(front.face + 1)
      .translate([0, 0, -0.5]),
  ),
);
if (position.length / 3 > 65535) throw Error("Too many points");
const words = Uint16Array.from([
  position.length / 3,
  ...position.map((v) => Math.round(v / front.unit) + 32768),
  ...index,
]);
await writeFile(
  new URL(`../src/editor/fronts/${name}.ts`, import.meta.url),
  await format(
    `// Generated by scripts/front.mjs. Do not edit.
export const cover = "${Buffer.from(words.buffer).toString("base64")}";`,
    { parser: "typescript" },
  ),
);
