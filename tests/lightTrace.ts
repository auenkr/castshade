// Independent check of the preview. It traces rays through the exported STL
// files from an LED with a real size, and shares no code with the simulator.
import { unzipSync } from "fflate";

export type Triangles = Float64Array; // nine numbers per triangle
const wallPlate = 2.4,
  half = 60; // from the drawing, in mm
export const sideNames = ["Top", "Right", "Bottom", "Left"];

export function readStl(bytes: Uint8Array): Triangles {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  const out = new Float64Array(9 * count);
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 9; k++)
      out[9 * i + k] = view.getFloat32(84 + 50 * i + 12 + 4 * k, true);
  return out;
}
function move(t: Triangles, f: (x: number, y: number, z: number) => number[]) {
  const out = new Float64Array(t.length);
  for (let i = 0; i < t.length; i += 3) out.set(f(t[i], t[i + 1], t[i + 2]), i);
  return out;
}
// Put the prints together as the assembly guide says, using rotations only.
// `wires` adds the two 0.2 mm wires in that bottom corner: one behind the other,
// or side by side as the worst case. `paper` adds the sheets behind a picture.
export function install(
  prints: Record<string, Triangles>,
  height: number,
  wires?: { corner: string; beside?: boolean },
  paper = false,
) {
  const front = height + 9 + wallPlate;
  const placed = [
    prints["Wall plate"],
    move(prints["Front cover"], (x, y, z) => [-x, y, front - z]),
    ...sideNames.map((name, i) => {
      const [nx, ny] = [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
      ][i];
      return move(prints[name], (x, y, z) => [
        nx * (half - z) + ny * x,
        ny * (half - z) - nx * x,
        y + wallPlate,
      ]);
    }),
  ];
  if (paper) {
    // The white card lies on the 10 mm ring of the wall plate.
    const c = 56.5,
      k = c - 7.5;
    const corners = [
      [k, -c],
      [c, -k],
      [c, k],
      [k, c],
      [-k, c],
      [-c, k],
      [-c, -k],
      [-k, -c],
    ];
    const put = (...points: number[][]) =>
      placed.push(Float64Array.from(points.flat()));
    for (const z of [12.4, 12.7])
      corners.forEach(([x, y], i) =>
        put([0, 0, z], [x, y, z], [...corners[(i + 1) % 8], z]),
      );
    // The tracing paper lies on the 2 mm face, around the post.
    const z = front - 2 - 0.05,
      n = 64;
    const at = (i: number, outside: boolean) => {
      const x = Math.cos((2 * Math.PI * i) / n),
        y = Math.sin((2 * Math.PI * i) / n);
      const r = outside ? 53 / Math.max(Math.abs(x), Math.abs(y)) : 4.5;
      return [r * x, r * y, z];
    };
    for (let i = 0; i < n; i++) {
      put(at(i, false), at(i, true), at(i + 1, true));
      put(at(i, false), at(i + 1, true), at(i + 1, false));
    }
  }
  if (wires) {
    const h = Math.SQRT1_2,
      s = wires.corner === "left" ? -1 : 1;
    for (const sign of [-1, 1]) {
      const along = 78.4 + (wires.beside ? 0 : 0.3 * sign),
        across = wires.beside ? 0.1 * sign : 0;
      const x = s * h * (along + across),
        y = h * (across - along);
      const ring = Array.from({ length: 16 }, (_, i) => [
        x + 0.1 * Math.cos((i * Math.PI) / 8),
        y + 0.1 * Math.sin((i * Math.PI) / 8),
      ]);
      const tube = ring.flatMap(([ax, ay], i) => {
        const [bx, by] = ring[(i + 1) % 16];
        const top = height + 9.6;
        return [
          ...[ax, ay, 0.6, bx, by, 0.6, bx, by, top],
          ...[ax, ay, 0.6, bx, by, top, ax, ay, top],
        ];
      });
      placed.push(Float64Array.from(tube));
    }
  }
  const all = new Float64Array(placed.reduce((n, t) => n + t.length, 0));
  let at = 0;
  for (const t of placed) {
    all.set(t, at);
    at += t.length;
  }
  return all;
}
export function readZip(bytes: Uint8Array) {
  const files = unzipSync(bytes);
  const prints: Record<string, Triangles> = {};
  for (const name of ["Wall plate", "Front cover", ...sideNames])
    prints[name] = readStl(files[name + ".stl"]);
  const paper = !!files["Paper template.svg"];
  const text = new TextDecoder().decode(files["Assembly.txt"]);
  const height = Number(text.match(/LED center (\d+) mm/)![1]);
  const diameter = 10 * Number(text.match(/diameter (\d+) cm/)![1]);
  const corner = text.match(/bottom (left|right) corner/)![1];
  return { prints, height, diameter, corner, paper };
}

// Halve long triangles so that their bounding boxes overlap less.
function shorten(t: Triangles, limit: number) {
  const out: number[] = [],
    work: number[][] = [];
  for (let i = 0; i < t.length; i += 9) {
    work.push(Array.from(t.subarray(i, i + 9)));
    while (work.length) {
      const v = work.pop()!;
      const length = (k: number) =>
        Math.hypot(
          ...[0, 1, 2].map((c) => v[3 * k + c] - v[((3 * k + 3) % 9) + c]),
        );
      const k = [0, 1, 2].reduce((m, j) => (length(j) > length(m) ? j : m));
      if (length(k) <= limit) {
        out.push(...v);
        continue;
      }
      const [a, b, c] = [0, 1, 2].map((j) => {
        const o = 3 * ((k + j) % 3);
        return v.slice(o, o + 3);
      });
      const m = a.map((x, j) => (x + b[j]) / 2);
      work.push([...a, ...m, ...c], [...m, ...b, ...c]);
    }
  }
  return Float64Array.from(out);
}

// Bounding volume tree with median splits.
export function tracer(source: Triangles) {
  const t = shorten(source, 6);
  const n = t.length / 9;
  const order = Uint32Array.from({ length: n }, (_, i) => i);
  const middle = Float64Array.from({ length: 3 * n }, (_, i) => {
    const o = 9 * Math.floor(i / 3) + (i % 3);
    return t[o] + t[o + 3] + t[o + 6];
  });
  const box: number[] = [],
    link: number[] = []; // [first, count] for a leaf, [right child, 0] otherwise
  function build(from: number, to: number) {
    const id = link.length / 2;
    link.push(0, 0);
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++)
      for (let k = 0; k < 9; k++) {
        const v = t[9 * order[i] + k];
        lo[k % 3] = Math.min(lo[k % 3], v);
        hi[k % 3] = Math.max(hi[k % 3], v);
      }
    box.push(...lo, ...hi);
    if (to - from <= 4) {
      link[2 * id] = from;
      link[2 * id + 1] = to - from;
      return;
    }
    const a = [0, 1, 2].reduce((m, k) =>
      hi[k] - lo[k] > hi[m] - lo[m] ? k : m,
    );
    order
      .subarray(from, to)
      .sort((i, j) => middle[3 * i + a] - middle[3 * j + a]);
    const m = (from + to) >> 1;
    build(from, m);
    link[2 * id] = link.length / 2;
    build(m, to);
  }
  build(0, n);
  const B = Float64Array.from(box),
    L = Int32Array.from(link),
    stack = new Int32Array(64);
  const hit = { t: 0, triangle: -1, normal: [0, 0, 0] };
  // Nearest hit between 0 and `far`, or any hit when only blocking matters.
  return function trace(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    far: number,
    any: boolean,
  ) {
    hit.t = far;
    hit.triangle = -1;
    const ix = 1 / dx,
      iy = 1 / dy,
      iz = 1 / dz;
    let top = 0;
    stack[top++] = 0;
    while (top) {
      const id = stack[--top],
        b = 6 * id;
      const x0 = (B[b] - ox) * ix,
        x1 = (B[b + 3] - ox) * ix,
        y0 = (B[b + 1] - oy) * iy,
        y1 = (B[b + 4] - oy) * iy,
        z0 = (B[b + 2] - oz) * iz,
        z1 = (B[b + 5] - oz) * iz;
      const near = Math.max(
        Math.min(x0, x1),
        Math.min(y0, y1),
        Math.min(z0, z1),
        0,
      );
      const end = Math.min(
        Math.max(x0, x1),
        Math.max(y0, y1),
        Math.max(z0, z1),
        hit.t,
      );
      if (!(near <= end + 1e-9)) continue;
      const count = L[2 * id + 1];
      if (!count) {
        stack[top++] = id + 1;
        stack[top++] = L[2 * id];
        continue;
      }
      for (let i = L[2 * id]; i < L[2 * id] + count; i++) {
        const o = 9 * order[i];
        const ax = t[o],
          ay = t[o + 1],
          az = t[o + 2];
        const ex = t[o + 3] - ax,
          ey = t[o + 4] - ay,
          ez = t[o + 5] - az;
        const fx = t[o + 6] - ax,
          fy = t[o + 7] - ay,
          fz = t[o + 8] - az;
        const px = dy * fz - dz * fy,
          py = dz * fx - dx * fz,
          pz = dx * fy - dy * fx;
        const det = ex * px + ey * py + ez * pz;
        if (Math.abs(det) < 1e-14) continue;
        const sx = ox - ax,
          sy = oy - ay,
          sz = oz - az;
        const u = (sx * px + sy * py + sz * pz) / det;
        if (u < 0 || u > 1) continue;
        const qx = sy * ez - sz * ey,
          qy = sz * ex - sx * ez,
          qz = sx * ey - sy * ex;
        const v = (dx * qx + dy * qy + dz * qz) / det;
        if (v < 0 || u + v > 1) continue;
        const d = (fx * qx + fy * qy + fz * qz) / det;
        if (d <= 1e-7 || d >= hit.t) continue;
        hit.t = d;
        hit.triangle = order[i];
        if (any) return hit;
        hit.normal[0] = ey * fz - ez * fy;
        hit.normal[1] = ez * fx - ex * fz;
        hit.normal[2] = ex * fy - ey * fx;
      }
    }
    return hit;
  };
}

// Kingbright's polar plot is far wider than a flat Lambertian face, so light
// must also leave the four sides of the 1.1 x 0.8 x 0.5 mm lens. Split each
// direction between the front face and the sides to match the plot.
const plot = [
  1, 0.998, 0.994, 0.986, 0.976, 0.962, 0.945, 0.924, 0.9, 0.872, 0.839, 0.803,
  0.76, 0.711, 0.654, 0.586, 0.5, 0.381, 0,
];
export function intensity(cosine: number) {
  const p = (Math.acos(Math.min(1, Math.max(0, cosine))) * 36) / Math.PI;
  const i = Math.min(17, Math.floor(p));
  return plot[i] + (p - i) * (plot[i + 1] - plot[i]);
}
export type Lamp = {
  height: number; // front of the lens
  x?: number;
  y?: number;
  flat?: boolean; // light from the front face only
};
export function random(seed = 1) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// A point on the lens as seen from (x, y, z).
export function emit(
  lamp: Lamp,
  x: number,
  y: number,
  z: number,
  rand: () => number,
  out: number[],
) {
  const dx = x - (lamp.x ?? 0),
    dy = y - (lamp.y ?? 0),
    dz = lamp.height - z;
  const cosine = dz / Math.hypot(dx, dy, dz);
  let px = (rand() - 0.5) * 1.1,
    py = (rand() - 0.5) * 0.8,
    pz = 0;
  if (!lamp.flat && rand() * intensity(cosine) > cosine) {
    // Choose a lens side by its projected width toward the point.
    const wx = Math.abs(dx) * 0.8,
      wy = Math.abs(dy) * 1.1;
    if (rand() * (wx + wy) < wx) px = Math.sign(dx) * 0.55;
    else py = Math.sign(dy) * 0.4;
    pz = rand() * 0.5;
  }
  out[0] = px + (lamp.x ?? 0);
  out[1] = py + (lamp.y ?? 0);
  out[2] = lamp.height + pz;
  return intensity(cosine);
}

// Share of the lamp visible from each cell of an n x n grid on the wall. Row 0
// is the top, as the wall looks from the room.
export function visible(
  trace: ReturnType<typeof tracer>,
  lamp: Lamp,
  diameter: number,
  n: number,
  samples: number,
) {
  const out = new Float32Array(n * n),
    rand = random(),
    p = [0, 0, 0];
  for (let i = 0; i < n * n; i++) {
    let seen = 0;
    for (let s = 0; s < samples; s++) {
      const x = (((i % n) + rand()) / n - 0.5) * diameter;
      const y = (0.5 - (Math.floor(i / n) + rand()) / n) * diameter;
      emit(lamp, x, y, 0, rand, p);
      if (trace(x, y, 0, p[0] - x, p[1] - y, p[2], 0.999999, true).triangle < 0)
        seen++;
    }
    out[i] = seen / samples;
  }
  return out;
}

// Illuminance at a wall point from light that has bounced inside the box, in
// the same unit as `direct`. Every surface is matte and reflects `albedo`.
export function bounced(
  trace: ReturnType<typeof tracer>,
  lamp: Lamp,
  x: number,
  y: number,
  albedo: number,
  samples: number,
  rand: () => number,
) {
  const p = [0, 0, 0];
  const depth = lamp.height + 9 + wallPlate;
  let sum = 0;
  for (let s = 0; s < samples; s++) {
    // Aim at a random point on one of the four outside faces.
    const face = Math.floor(rand() * 4),
      a = (rand() - 0.5) * 2 * half,
      z = rand() * depth;
    const n = [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
    ][face];
    const q = [n[0] * half + n[1] * a, n[1] * half - n[0] * a, z];
    let o = [x, y, 0],
      d = [q[0] - x, q[1] - y, z];
    const far = Math.hypot(...d);
    d = d.map((v) => v / far);
    const facing = -(d[0] * n[0] + d[1] * n[1]);
    if (facing <= 0) continue;
    let weight = (d[2] * facing * 4 * 2 * half * depth) / (far * far);
    for (let bounce = 0; bounce < 6; bounce++) {
      const hit = trace(o[0], o[1], o[2], d[0], d[1], d[2], 1e4, false);
      if (hit.triangle < 0) break;
      const length = Math.hypot(...hit.normal);
      let m = hit.normal.map((v) => v / length);
      if (m[0] * d[0] + m[1] * d[1] + m[2] * d[2] > 0) m = m.map((v) => -v);
      o = o.map((v, i) => v + d[i] * hit.t + m[i] * 1e-4);
      if (o[2] <= 0) break;
      weight *= albedo;
      const strength =
        o[2] < lamp.height ? emit(lamp, o[0], o[1], o[2], rand, p) : 0;
      if (strength) {
        const l = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
        const r = Math.hypot(...l);
        const c = (l[0] * m[0] + l[1] * m[1] + l[2] * m[2]) / r;
        if (
          c > 0 &&
          trace(o[0], o[1], o[2], l[0], l[1], l[2], 0.99999, true).triangle < 0
        )
          sum += (weight * strength * c) / (r * r * Math.PI);
      }
      // Continue in a random direction, weighted by the cosine.
      const w = 2 * rand() - 1,
        f = 2 * Math.PI * rand(),
        g = Math.sqrt(1 - w * w);
      d = [m[0] + g * Math.cos(f), m[1] + g * Math.sin(f), m[2] + w];
      const e = Math.hypot(...d);
      d = d.map((v) => v / e);
    }
  }
  return sum / samples;
}
// Unblocked illuminance at a wall point from the lamp alone.
export function direct(lamp: Lamp, x: number, y: number) {
  const r = Math.hypot(x, y, lamp.height);
  const c = lamp.height / r;
  return (intensity(c) * c) / (r * r);
}
