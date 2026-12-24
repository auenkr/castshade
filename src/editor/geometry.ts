import triangulate from "cdt2d";
import { ShapeUtils, Vector2 } from "three";
// Millimeters. The mounting wall is z=0. Side indices run clockwise from top.
export const R = 28.8,
  thickness = 1.2,
  outer = R + thickness,
  plate = 2.4,
  start = 7.5,
  cols = 120,
  defaultDiameterCM = 75,
  maxDiameterCM = 90,
  postGap = 13,
  mountSpacing = 32,
  N = 800;
export const names = ["Top", "Right", "Bottom", "Left"];
export const axes = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];
export type Panel = {
  cells: Uint8Array;
  stops: number[];
  side: number;
  bridges: number;
};
export type Design = { height: number; diameter: number; panels: Panel[] };
export const lid = (height: number) => height + 9;

// Keep the two glue bands and join islands on each individual flat print.
// No mandatory corner rails, which would draw an X across the image.
export function connect(cells: Uint8Array) {
  let bridges = 0;
  const len = cells.length;
  for (;;) {
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = cols; i < len; i++) {
        if (i % cols === 0) continue;
        if (
          cells[i] === cells[i - cols - 1] &&
          cells[i - 1] === cells[i - cols] &&
          cells[i] !== cells[i - 1]
        ) {
          cells[i] = cells[i - 1] = 1;
          changed = true;
        }
      }
    }
    const parent = new Int32Array(len).fill(-1),
      q = new Int32Array(len);
    let end = 1;
    parent[0] = 0;
    function neighbors(i: number) {
      return [
        i + cols,
        i - cols,
        i % cols ? i - 1 : -1,
        (i + 1) % cols ? i + 1 : -1,
      ];
    }
    for (let h = 0; h < end; h++)
      for (const k of neighbors(q[h])) {
        if (cells[k] && parent[k] === -1) {
          parent[k] = q[h];
          q[end++] = k;
        }
      }
    if (!cells.some((v, i) => v && parent[i] < 0)) return bridges;
    if (++bridges > 80)
      throw Error("Too many disconnected details. Simplify the image.");
    search: for (let h = 0; h < end; h++)
      for (const k of neighbors(q[h])) {
        if (parent[k] !== -1) continue;
        if (cells[k]) {
          const path: number[] = [];
          for (let j = q[h]; !cells[j]; j = parent[j]) path.push(j);
          for (const j of path) {
            cells[j] =
              cells[j + (j % cols === cols - 1 ? -1 : 1)] =
              cells[j + cols] =
                1;
          }
          break search;
        }
        parent[k] = q[h];
        q[end++] = k;
      }
  }
}

export function isDark(
  pixels: Uint8ClampedArray,
  i: number,
  threshold: number,
  invert: boolean,
) {
  const lum = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
  return pixels[i + 3] >= 128 && lum < threshold !== invert;
}

export function design(
  pixels: Uint8ClampedArray,
  threshold: number,
  invert: boolean,
  height: number,
  diameter: number,
): Design {
  if (
    height < 60 ||
    height > 90 ||
    diameter < 320 ||
    diameter > maxDiameterCM * 10 ||
    pixels.length !== N * N * 4
  )
    throw Error("Invalid projection dimensions.");
  // The final opening boundary follows the cone from the LED to the target circle.
  const stops = Array.from(
    { length: cols + 1 },
    (_, i) =>
      height * (1 - (2 * R * Math.hypot(1, (2 * i) / cols - 1)) / diameter),
  );
  const rows = Math.floor((stops[0] - start) / 0.42);
  let dark = 0,
    open = 0;
  const panels = axes.map(([nx, ny], side) => {
    const cells = new Uint8Array(cols * (rows + 2)).fill(1);
    for (let y = 1; y <= rows; y++) {
      for (let x = 0; x < cols; x++) {
        const z =
          start + (((stops[x] + stops[x + 1]) / 2 - start) * (y - 0.5)) / rows;
        const mag = height / (height - z);
        const tangent = R * ((2 * (x + 0.5)) / cols - 1);
        const u = ((nx * R + ny * tangent) * mag) / diameter;
        const v = ((ny * R - nx * tangent) * mag) / diameter;

        const i =
          4 * (Math.floor((0.5 - v) * N) * N + Math.floor((0.5 + u) * N));
        if (isDark(pixels, i, threshold, invert)) dark++;
        else {
          open++;
          cells[y * cols + x] = 0;
        }
      }
    }
    return { cells, stops, side, bridges: connect(cells) };
  });
  if (!dark || !open)
    throw Error("No contrast outside the box. Adjust the image or scale.");
  if (panels.every((p) => p.cells.every(Boolean)))
    throw Error("No openings remain.");
  return { panels, height, diameter };
}

// Trace a wall point back to its first side intersection. Both faces of
// every cut share the same rays, so sampling the inner face is sufficient.
export function lit(d: Design, x: number, y: number) {
  const r = Math.max(Math.abs(x), Math.abs(y));
  if (r <= outer) return false;
  const side = Math.abs(y) >= Math.abs(x) ? (y > 0 ? 0 : 2) : x > 0 ? 1 : 3;
  const [nx, ny] = axes[side];
  const { cells, stops } = d.panels[side];
  const t = ((1 + (ny * x - nx * y) / r) * cols) / 2;
  const col = Math.min(cols - 1, Math.max(0, Math.floor(t)));
  const stop = stops[col] + (stops[col + 1] - stops[col]) * (t - col);
  const z = d.height * (1 - R / r);
  if (z < start || z >= stop) return false;
  const row =
    1 + Math.floor(((z - start) * (cells.length / cols - 2)) / (stop - start));
  return cells[row * cols + col] === 0;
}

// Walk each exposed cell edge once with material on the left. Connectivity
// repair ensures that each perimeter vertex has exactly one outgoing edge.
function contours({ cells, stops }: Panel, height: number) {
  const rows = cells.length / cols,
    stride = cols + 1;
  const next = new Map<number, number>();
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    const x = i % cols,
      y = Math.floor(i / cols),
      k = x + stride * y;
    if (!cells[i - cols]) next.set(k, k + 1);
    if (x === cols - 1 || !cells[i + 1]) next.set(k + 1, k + stride + 1);
    if (!cells[i + cols]) next.set(k + stride + 1, k + stride);
    if (!x || !cells[i - 1]) next.set(k + stride, k);
  }
  const loops: Vector2[][] = [];
  while (next.size) {
    const first = next.keys().next().value!;
    let k = first;
    const raw: Vector2[] = [];
    do {
      const x = k % stride,
        y = Math.floor(k / stride);
      raw.push(
        new Vector2(
          ((2 * x) / cols - 1) * R,
          y === 0
            ? plate
            : y === rows
              ? lid(height)
              : start + ((stops[x] - start) * (y - 1)) / (rows - 2),
        ),
      );
      const j = next.get(k);
      if (j === undefined) throw Error("Open contour");
      next.delete(k);
      k = j;
    } while (k !== first);
    const fixed = (v: Vector2) =>
      Math.abs(v.x) === R || v.y === plate || v.y === lid(height);
    // Fair sampled outlines in the panel plane. Limit displacement to keep
    // single-line features and lock both mounting bands and all miter joints.
    let curve = raw;
    for (let pass = 0; pass < (raw.length < 14 ? 2 : 8); pass++) {
      curve = curve.map((v, i) => {
        if (fixed(v)) return v;
        const before = curve[(i + curve.length - 1) % curve.length],
          after = curve[(i + 1) % curve.length];
        const midpoint = before.clone().lerp(after, 0.5);
        return v
          .clone()
          .lerp(midpoint, 0.5)
          .sub(raw[i])
          .clampLength(0, 0.26)
          .add(raw[i]);
      });
    }
    // Subdivide the corners once more before triangulating the two skins.
    const rounded: Vector2[] = [];
    curve.forEach((v, i) => {
      if (fixed(v)) {
        rounded.push(v);
        return;
      }
      for (const dir of [-1, 1])
        rounded.push(
          v.clone().lerp(curve[(i + curve.length + dir) % curve.length], 0.25),
        );
    });
    // Preserve the square joints while rounding short, tightly curved segments.
    const smooth = rounded.flatMap((v, i) =>
      fixed(v)
        ? [v]
        : [-1, 1].map((dir) =>
            v
              .clone()
              .lerp(rounded[(i + rounded.length + dir) % rounded.length], 0.25),
          ),
    );
    const clean: Vector2[] = [];
    // Avoid long runs of collinear vertices and nearly zero area STL facets.
    for (const v of smooth) {
      while (clean.length >= 2) {
        const a = clean[clean.length - 2],
          b = clean[clean.length - 1];
        const cross = (v.x - a.x) * (b.y - a.y) - (v.y - a.y) * (b.x - a.x);
        if (Math.abs(cross) > 0.0002 * v.distanceTo(a)) break;
        clean.pop();
      }
      clean.push(v);
    }
    loops.push(clean);
  }
  return loops.sort((a, b) => ShapeUtils.area(b) - ShapeUtils.area(a));
}

// Both skins share the same contour indexing. Scale every aperture about
// the emitter, keeping the outside surface flush against the print bed.
export function panelMesh(panel: Panel, height: number) {
  const loops = contours(panel, height);
  const points: number[] = [],
    faces: number[] = [];
  const count = loops.reduce((n, l) => n + l.length, 0);
  for (const inner of [false, true]) {
    const scale = inner ? 1 : outer / R;
    const rings = loops.map((loop) =>
      loop.map((v) => {
        const y =
          v.y === plate || v.y === lid(height)
            ? v.y
            : height + (v.y - height) * scale;
        const pt = new Vector2(
          Math.fround(v.x * scale),
          Math.fround(y - plate),
        );
        points.push(pt.x, pt.y, inner ? thickness : 0);
        return pt;
      }),
    );
    let index = 0;
    const edges = rings.flatMap((ring) => {
      const start = index;
      return ring.map((_, j) => [index++, start + ((j + 1) % ring.length)]);
    });
    for (const [a, b, c] of triangulate(
      rings.flat().map((v) => [v.x, v.y]),
      edges,
      { exterior: false },
    )) {
      if (inner) faces.push(count + a, count + b, count + c);
      else faces.push(c, b, a);
    }
  }
  let base = 0;
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i++) {
      const a = base + i,
        b = base + ((i + 1) % loop.length);
      faces.push(a, b, b + count, a, b + count, a + count);
    }
    base += loop.length;
  }
  return { points, faces };
}

// Both a dark pixel and a light pixel must reach past the rear glue band.
// Use the far edge of each pixel so this fast bound only rules out settings
// that cannot work. The actual panel and ray checks still decide acceptance.
export function projectionLimits(
  pixels: Uint8ClampedArray,
  threshold: number,
  invert: boolean,
  height: number,
  diameter: number,
) {
  let dark = 0,
    light = 0;
  for (let y = 0; y < N; y++) {
    const dy = Math.abs(y + 0.5 - N / 2) - 0.5;
    for (let x = 0; x < N; x++) {
      const dx = Math.abs(x + 0.5 - N / 2) - 0.5;
      if (dx * dx + dy * dy > (N * N) / 4) continue;
      const reach = (Math.max(dx, dy) + 1) / N;
      const i = (y * N + x) * 4;
      if (isDark(pixels, i, threshold, invert)) dark = Math.max(dark, reach);
      else light = Math.max(light, reach);
    }
  }
  const edge = Math.min(dark, light),
    r = edge * diameter;
  return {
    minDiameter: Math.max(
      32,
      Math.ceil((R * height) / ((height - start) * edge * 10)),
    ),
    minHeight:
      r <= R ? Infinity : Math.max(60, Math.ceil((start * r) / (r - R))),
  };
}
