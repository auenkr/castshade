import { Vector3, type Mesh } from "three";
import { N, R, start } from "./geometry.ts";
import type { Corner } from "./led.ts";

// The ring at the wall end blocks a little more than the lid.
export const excludedWidth = (height: number) =>
  (2 * R * height) / (height - start);

// Point-source shadow mapping. Project every triangle between the emitter
// and wall, independently of the masks used to generate the side panels.
export const HD = 4096;
export function simulate(
  objects: Mesh[],
  height: number,
  diameter: number,
  resolution = N,
) {
  const N = resolution;
  const blocked = new Uint8Array(N * N);
  function fill(a: Vector3, b: Vector3, c: Vector3) {
    const first = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y) - 0.5));
    const end = Math.min(N, Math.ceil(Math.max(a.y, b.y, c.y) - 0.5));
    const vs = [a, b, c];
    for (let row = first; row < end; row++) {
      let left = Infinity,
        right = -Infinity;
      const y = row + 0.5;
      for (let j = 0; j < 3; j++) {
        const v = vs[j],
          w = vs[(j + 1) % 3];
        if (v.y > y === w.y > y) continue;
        const x = v.x + ((y - v.y) * (w.x - v.x)) / (w.y - v.y);
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
      const from = Math.max(0, Math.ceil(left - 0.5)),
        to = Math.min(N, Math.ceil(right - 0.5));
      if (to > from) blocked.fill(1, row * N + from, row * N + to);
    }
  }
  // At this near plane the nearest side already projects beyond the image.
  const near = height - 1;
  function project(v: Vector3) {
    const scale = (N * height) / (diameter * (height - v.z));
    return new Vector3(N / 2 + v.x * scale, N / 2 - v.y * scale, 0);
  }
  for (const obj of objects) {
    obj.updateMatrixWorld();
    const pos = obj.geometry.getAttribute("position"),
      idx = obj.geometry.index;
    const points = Array.from({ length: pos.count }, (_, i) =>
      new Vector3().fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld),
    );
    const projected = points.map((v) => (v.z <= near ? project(v) : null));
    for (let i = 0; i < (idx?.count ?? pos.count); i += 3) {
      const a = idx ? idx.getX(i) : i,
        b = idx ? idx.getX(i + 1) : i + 1,
        c = idx ? idx.getX(i + 2) : i + 2;
      const pa = projected[a],
        pb = projected[b],
        pc = projected[c];
      if (pa && pb && pc) {
        fill(pa, pb, pc);
        continue;
      }
      if (!pa && !pb && !pc) continue;
      const polygon: Vector3[] = [],
        tri = [a, b, c];
      for (let j = 0; j < 3; j++) {
        const k = tri[j],
          v = points[k],
          w = points[tri[(j + 1) % 3]];
        if (projected[k]) polygon.push(projected[k]!);
        if (v.z <= near !== w.z <= near)
          polygon.push(project(v.clone().lerp(w, (near - v.z) / (w.z - v.z))));
      }
      for (let j = 2; j < polygon.length; j++)
        fill(polygon[0], polygon[j - 1], polygon[j]);
    }
  }
  return blocked;
}

// The two wires cross the light in one of the bottom corners. Choose the corner
// with the least light along the way, where their thin line shows least.
export function darkCorner(
  blocked: Uint8Array,
  height: number,
  diameter: number,
): Corner {
  const n = Math.sqrt(blocked.length);
  const light = (side: number) => {
    let sum = 0;
    for (
      let r = excludedWidth(height) * Math.SQRT1_2;
      r < diameter / 2;
      r += diameter / n
    ) {
      const at = r * Math.SQRT1_2 * (n / diameter);
      const x = Math.floor(n / 2 + side * at),
        y = Math.floor(n / 2 + at);
      for (let k = -2; k <= 2; k++) sum += +!blocked[y * n + x + k];
    }
    return sum;
  };
  return light(-1) < light(1) ? "left" : "right";
}

export function compare(
  blocked: Uint8Array,
  pixels: Uint8ClampedArray,
  threshold: number,
  invert: boolean,
  height: number,
  diameter: number,
) {
  let union = 0,
    intersection = 0,
    target = 0,
    visible = 0;
  const half = excludedWidth(height) / 2;
  for (let i = 0; i < N * N; i++) {
    const x = (((i % N) + 0.5 - N / 2) * diameter) / N,
      y = ((Math.floor(i / N) + 0.5 - N / 2) * diameter) / N;
    if (
      x * x + y * y > (diameter * diameter) / 4 ||
      Math.max(Math.abs(x), Math.abs(y)) <= half
    )
      continue;
    const j = i * 4;
    const dark =
      pixels[j + 3] >= 128 &&
      0.299 * pixels[j] + 0.587 * pixels[j + 1] + 0.114 * pixels[j + 2] <
        threshold !==
        invert;
    if (dark) target++;
    if (!blocked[i]) visible++;
    if (blocked[i] || dark) union++;
    if (blocked[i] && dark) intersection++;
  }
  if (!target || !visible)
    throw Error("No matching silhouette. Adjust the crop or threshold.");
  return { overlap: intersection / union, recall: intersection / target };
}
