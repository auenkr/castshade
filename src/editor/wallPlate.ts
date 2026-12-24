import * as T from "three";
import triangulate from "cdt2d";
import { mountSpacing, outer, plate, R } from "./geometry.ts";

export const mount = {
  entry: 9.6,
  slot: 4.6,
  travel: 10,
  rimHeight: 3,
  rimWidth: 1.6,
  clearance: 0.35,
} as const;

type Point = [number, number];
function square(r: number): Point[] {
  return [
    [-r, -r],
    [r, -r],
    [r, r],
    [-r, r],
  ];
}

// Clockwise hole. The wide end goes below the screw seat so gravity
// keeps both heads captured when the assembled box slides down.
function keyhole(x: number) {
  const small = mount.slot / 2,
    big = mount.entry / 2;
  const a = Math.acos(small / big);
  function arc(y: number, r: number, from: number, to: number, n: number) {
    return Array.from({ length: n + 1 }, (_, i): Point => {
      const t = from + ((to - from) * i) / n;
      return [x + r * Math.cos(t), y + r * Math.sin(t)];
    });
  }
  return [
    ...arc(0, small, Math.PI, 0, 24),
    ...arc(-mount.travel, big, a, -Math.PI - a, 48),
  ];
}

// Single watertight solid, printed flat with the raised locating rim up.
export function wallPlate() {
  const points: number[] = [],
    faces: number[] = [];
  function ring(loop: Point[], z: number) {
    return loop.map(
      ([x, y]) => points.push(Math.fround(x), Math.fround(y), z) / 3 - 1,
    );
  }
  function surface(loops: number[][], down = false) {
    const ids = loops.flat();
    const edges: number[][] = [];
    let start = 0;
    for (const loop of loops) {
      loop.forEach((_, i) =>
        edges.push([start + i, start + ((i + 1) % loop.length)]),
      );
      start += loop.length;
    }
    const xy = ids.map((i) => [points[3 * i], points[3 * i + 1]]);
    for (const [a, b, c] of triangulate(xy, edges, { exterior: false })) {
      if (down) faces.push(ids[c], ids[b], ids[a]);
      else faces.push(ids[a], ids[b], ids[c]);
    }
  }
  function walls(low: number[], high: number[]) {
    low.forEach((a, i) => {
      const j = (i + 1) % low.length;
      faces.push(a, low[j], high[j], a, high[j], high[i]);
    });
  }
  const loops = [
    square(outer),
    keyhole(-mountSpacing / 2),
    keyhole(mountSpacing / 2),
  ];
  const bottom = loops.map((loop) => ring(loop, 0));
  const top = loops.map((loop) => ring(loop, plate));
  surface(bottom, true);
  bottom.forEach((loop, i) => walls(loop, top[i]));
  const radius = R - mount.clearance;
  const rim = [square(radius), square(radius - mount.rimWidth).reverse()];
  const foot = rim.map((loop) => ring(loop, plate));
  const crest = rim.map((loop) => ring(loop, plate + mount.rimHeight));
  surface([top[0], foot[0]]);
  surface([foot[1], ...top.slice(1)]);
  foot.forEach((loop, i) => walls(loop, crest[i]));
  surface(crest);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setIndex(faces);
  return g;
}

export function mountingTemplate() {
  const centers = [-mountSpacing / 2, mountSpacing / 2];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="90mm" height="100mm" viewBox="0 0 90 100">
  <rect width="90" height="100" fill="white"/>
  <g font-family="sans-serif" text-anchor="middle" fill="#252525">
    <text x="45" y="7" font-size="4" font-weight="bold">Shadowform · Wall template</text>
    <text x="45" y="13" font-size="3">Print at 100% and check the scale before use</text>
    <g transform="translate(45 49)">
      <rect x="${-outer}" y="${-outer}" width="${2 * outer}" height="${2 * outer}" fill="none" stroke="#777" stroke-width=".25" stroke-dasharray="2 1"/>
      <text y="-23" font-size="3">↑ TOP · cable exit</text>
      <path d="M${centers[0]} -6v-5h${mountSpacing}v5" stroke="#777" stroke-width=".2" fill="none"/>
      <text y="-13" font-size="3.5">${mountSpacing} mm</text>
      ${centers.map((x) => `<g transform="translate(${x} 0)" fill="none" stroke="#111" stroke-width=".25"><circle r="2"/><path d="M-4 0h8M0 -4v8"/></g>`).join("")}
      <text y="12" font-size="3.1">Level and mark both centers</text>
      <text y="23" font-size="2.8">Leave room above to lift off the box</text>
    </g>
    <path d="M35 86v4m0 -2h20m0 -2v4" fill="none" stroke="#111" stroke-width=".3"/>
    <text x="45" y="95" font-size="3">20 mm scale check</text>
  </g>
</svg>`;
}
