import { front } from "./geometry.ts";

type Mesh = { position: number[]; index: number[] };
// The openings are outlines in mm, as [x, y] seen from the room.
export type Cover = Mesh & { openings: number[][][] };
// Unpack a front cover made by scripts/front.mjs: the number of vertices, their
// coordinates and the triangles, all as 16-bit numbers.
export function readCover(text: string): Cover {
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const words = new Uint16Array(bytes.buffer);
  const end = 1 + 3 * words[0];
  const mesh = {
    position: Array.from(
      words.subarray(1, end),
      (v) => (v - 32768) * front.unit,
    ),
    index: Array.from(words.subarray(end)),
  };
  return { ...mesh, openings: openings(mesh) };
}
// Read the openings off the outside face, so the preview shows what prints.
function openings({ position, index }: Mesh) {
  const flat = (v: number) => Math.abs(position[3 * v + 2]) < 1e-6;
  const edges = new Set<string>();
  for (let i = 0; i < index.length; i += 3) {
    const t = index.slice(i, i + 3);
    if (t.every(flat)) t.forEach((a, k) => edges.add(`${a},${t[(k + 1) % 3]}`));
  }
  const next = new Map<number, number[]>();
  for (const edge of edges) {
    const [a, b] = edge.split(",").map(Number);
    if (edges.has(`${b},${a}`)) continue;
    next.set(a, [...(next.get(a) ?? []), b]);
  }
  const loops: number[][][] = [];
  for (const [start, ends] of next)
    while (ends.length) {
      const loop: number[][] = [];
      let v = start;
      do {
        loop.push([-position[3 * v], position[3 * v + 1]]);
        v = next.get(v)!.pop()!;
      } while (v !== start);
      loops.push(loop);
    }
  // The rest is the edge of the cover itself.
  return loops.filter((loop) => loop.every(([x]) => Math.abs(x) <= front.half));
}
