import triangulate from "cdt2d";
import { ShapeUtils, Vector2 } from "three";
// Millimeters. The mounting wall is z=0. Side indices run clockwise from top.
export const R = 28,
  thickness = 2,
  outer = R + thickness,
  plate = 2.4,
  start = 13.5,
  cols = 120,
  defaultDiameterCM = 75,
  maxDiameterCM = 90,
  mountSpacing = 32,
  N = 800;
// Screwed joints shared by the sides, wall plate and front cover.
export const joint = {
  clearance: 0.1, // per face at the miters, both ends and the rims
  rimHeight: 8,
  rimWidth: 4.5,
  screwX: 16,
  rear: 2.7, // screw axis from the wall plate and from the front cover
  front: 4.5,
  pilot: 0.85,
  hole: 1.15,
  head: 2.1,
  sink: 0.95,
} as const;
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
  side: number; // number marked on the part, not where it is installed
  bridges: number;
};
// Artwork for the panel in each position when sides are swapped or replaced.
export type Side = { id: number; pixels: Uint8ClampedArray };
export type Design = { height: number; diameter: number; panels: Panel[] };
export const lid = (height: number) => height + 9;

// Keep the two screw bands and join islands on each individual flat print.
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

// Cells across each brace and the least sideways travel between its ends.
export const brace = { width: 3, lean: 40 } as const;

// Two straight braces that lean in opposite directions stop the open sides
// racking like a parallelogram. Try every line between the two end bands and
// keep the pair that covers the least lit wall. Dark artwork costs nothing.
export function reinforce(cells: Uint8Array, stops: number[], height: number) {
  const rows = cells.length / cols - 2;
  const w: number = brace.width,
    last = cols - w;
  // Light lost when a brace starts at column x in each row.
  const cost = new Float64Array(rows * (last + 1));
  for (let y = 0; y < rows; y++) {
    let sum = 0;
    for (let x = 0; x < cols; x++) {
      const area = (i: number) => {
        if (cells[(y + 1) * cols + i]) return 0;
        const stop = (stops[i] + stops[i + 1]) / 2;
        const z = start + ((stop - start) * (y + 0.5)) / rows;
        // Wall area per unit of panel area, at equal spacing in z.
        return (stop - start) / (height - z) ** 3;
      };
      sum += area(x);
      if (x >= w) sum -= area(x - w);
      if (x >= w - 1) cost[y * (last + 1) + x - w + 1] = Math.max(0, sum);
    }
  }
  const column = (from: number, to: number, y: number) =>
    Math.round(from + ((to - from) * y) / (rows - 1));
  let added = 0;
  const chosen = [1, -1].map((side) => {
    let best = Infinity,
      ends = [0, 0];
    for (let from = 0; from <= last; from++)
      for (let to = 0; to <= last; to++) {
        if ((to - from) * side < brace.lean) continue;
        let total = 0;
        for (let y = 0; y < rows && total < best; y++)
          total += cost[y * (last + 1) + column(from, to, y)];
        if (total < best) {
          best = total;
          ends = [from, to];
        }
      }
    return ends;
  });
  for (const [from, to] of chosen) {
    let lit = false;
    for (let y = 0; y < rows; y++) {
      const i = (y + 1) * cols + column(from, to, y);
      for (let j = i; j < i + w; j++) {
        lit ||= !cells[j];
        cells[j] = 1;
      }
    }
    if (lit) added++;
  }
  return added;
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
  sides?: Side[],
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
    const source = sides?.[side].pixels ?? pixels;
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
        if (isDark(source, i, threshold, invert)) dark++;
        else {
          open++;
          cells[y * cols + x] = 0;
        }
      }
    }
    const braces = cells.includes(0) ? reinforce(cells, stops, height) : 0;
    return {
      cells,
      stops,
      side: sides?.[side].id ?? side,
      bridges: braces + connect(cells),
    };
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

// A sliver's third corner sits on its longest edge. Flip that edge into the
// neighboring triangle. Returns false if a sliver borders the outline.
function removeSlivers(
  xy: number[][],
  triangles: number[][],
  outline: number[][],
) {
  const area = (a: number, b: number, c: number) =>
    (xy[b][0] - xy[a][0]) * (xy[c][1] - xy[a][1]) -
    (xy[b][1] - xy[a][1]) * (xy[c][0] - xy[a][0]);
  const flat = 1e-5;
  const key = (a: number, b: number) => a * xy.length + b;
  const queue = triangles.flatMap((t, i) =>
    Math.abs(area(t[0], t[1], t[2])) < flat ? [i] : [],
  );
  if (!queue.length) return true;
  const sign = Math.sign(
    triangles.reduce((sum, [a, b, c]) => sum + area(a, b, c), 0),
  );
  const owner = new Map<number, number>();
  const claim = (i: number) =>
    triangles[i].forEach((a, j) =>
      owner.set(key(a, triangles[i][(j + 1) % 3]), i),
    );
  triangles.forEach((_, i) => claim(i));
  const fixed = new Set(outline.flatMap(([a, b]) => [key(a, b), key(b, a)]));
  for (let steps = 0; queue.length; steps++) {
    if (steps > 1000) return false;
    const i = queue.pop()!;
    const t = triangles[i];
    if (sign * area(t[0], t[1], t[2]) >= flat) continue;
    const length = (j: number) =>
      Math.hypot(
        xy[t[j]][0] - xy[t[(j + 1) % 3]][0],
        xy[t[j]][1] - xy[t[(j + 1) % 3]][1],
      );
    const j = [0, 1, 2].reduce((m, k) => (length(k) > length(m) ? k : m));
    const [a, b, c] = [t[j], t[(j + 1) % 3], t[(j + 2) % 3]];
    const other = owner.get(key(b, a));
    if (fixed.has(key(a, b)) || other === undefined) return false;
    const d = triangles[other].find((v) => v !== a && v !== b)!;
    // Both new triangles must keep their winding.
    if (sign * area(a, d, c) <= 0 || sign * area(d, b, c) <= 0) return false;
    triangles[i] = [a, d, c];
    triangles[other] = [d, b, c];
    owner.delete(key(a, b));
    owner.delete(key(b, a));
    claim(i);
    claim(other);
    queue.push(i, other);
  }
  return true;
}
// Give each circle its own starting angle. Points on shared rows would leave
// flat triangles between the holes.
function circle(x: number, y: number, r: number, n = 32) {
  const phase = 0.037 + ((x * 0.013 + y * 0.0071) % 0.11);
  return Array.from({ length: n }, (_, i) => {
    const a = phase - (2 * Math.PI * i) / n;
    return new Vector2(x + r * Math.cos(a), y + r * Math.sin(a));
  });
}
// Both skins share the same contour indexing. Scale every aperture about
// the emitter, keeping the outside surface flush against the print bed.
export function panelMesh(panel: Panel, height: number) {
  const loops = contours(panel, height);
  const top = lid(height) - plate;
  const { clearance, screwX, rear, front, hole, head, sink } = joint;
  const screws = [-screwX, screwX].flatMap((x) => [
    [x, rear],
    [x, top - front],
  ]);
  // One to four dots identify the side. The cover hides them in use.
  const dots = Array.from({ length: panel.side + 1 }, (_, i) => [
    3 * (i - panel.side / 2),
    top - front,
  ]);
  const points: number[] = [],
    faces: number[] = [];
  function add(ring: Vector2[], z: number) {
    return ring.map((v) => {
      points.push(Math.fround(v.x), Math.fround(v.y), z);
      return points.length / 3 - 1;
    });
  }
  function walls(low: number[], high: number[]) {
    low.forEach((a, i) => {
      const j = (i + 1) % low.length;
      faces.push(a, low[j], high[j], a, high[j], high[i]);
    });
  }
  function surface(rings: number[][], up: boolean) {
    const ids = rings.flat();
    let base = 0;
    const edges = rings.flatMap((ring) => {
      const first = base;
      base += ring.length;
      return ring.map((_, i) => [first + i, first + ((i + 1) % ring.length)]);
    });
    const xy = ids.map((i) => [points[3 * i], points[3 * i + 1]]);
    const cut = (delaunay: boolean) =>
      triangulate(xy, edges, { exterior: false, delaunay });
    // Full refinement is about 50 times slower, so repair slivers directly.
    let triangles = cut(false);
    if (!removeSlivers(xy, triangles, edges)) triangles = cut(true);
    for (const [a, b, c] of triangles)
      faces.push(...(up ? [a, b, c] : [c, b, a]).map((i) => ids[i]));
  }
  const [outside, inside] = [outer / R, 1].map((scale) =>
    loops.map((loop) =>
      add(
        loop.map((v) => {
          const x = v.x * scale;
          return new Vector2(
            Math.abs(v.x) === R ? x - Math.sign(x) * clearance : x,
            v.y === plate
              ? clearance
              : v.y === lid(height)
                ? top - clearance
                : height + (v.y - height) * scale - plate,
          );
        }),
        scale === 1 ? thickness : 0,
      ),
    ),
  );
  outside.forEach((ring, i) => walls(ring, inside[i]));
  for (const [x, y] of screws) {
    const rings = [
      add(circle(x, y, head), 0),
      add(circle(x, y, hole), sink),
      add(circle(x, y, hole), thickness),
    ];
    walls(rings[0], rings[1]);
    walls(rings[1], rings[2]);
    outside.push(rings[0]);
    inside.push(rings[2]);
  }
  for (const [x, y] of dots) {
    const floor = add(circle(x, y, 0.8, 16), thickness - 0.6);
    const rim = add(circle(x, y, 0.8, 16), thickness);
    walls(floor, rim);
    surface([floor.toReversed()], true);
    inside.push(rim);
  }
  surface(outside, false);
  surface(inside, true);
  return { points, faces };
}

// Both a dark pixel and a light pixel must reach past the rear screw band.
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
