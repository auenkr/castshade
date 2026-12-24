import { isDark, N, type Side } from "./geometry.ts";

// Four physical sides and the position each one is installed in.
export type Sides = {
  order: number[]; // marked side number in each position, clockwise from top
  art: (SideArt | undefined)[]; // replacement artwork by side number
};
// Binary mask, turned so that the side sits in its original position.
export type SideArt = { name: string; pixels: Uint8ClampedArray };
export const originalSides: Sides = { order: [0, 1, 2, 3], art: [] };
export const isOriginal = ({ order, art }: Sides) =>
  order.every((id, i) => id === i) && !art.some(Boolean);

export function swapSides(sides: Sides, position: number, id: number): Sides {
  const order = sides.order.slice();
  order[order.indexOf(id)] = order[position];
  order[position] = id;
  return { ...sides, order };
}

// Flatten each source with its own threshold so that sides can be mixed.
export function binarize(
  pixels: Uint8ClampedArray,
  threshold: number,
  invert: boolean,
) {
  const out = new Uint8ClampedArray(pixels.length).fill(255);
  for (let i = 0; i < pixels.length; i += 4)
    if (isDark(pixels, i, threshold, invert)) out.fill(0, i, i + 3);
  return out;
}

// Clockwise quarter turns, matching the order of the positions.
export function rotate(pixels: Uint8ClampedArray, turns: number) {
  turns = ((turns % 4) + 4) % 4;
  if (!turns) return pixels;
  const from = new Uint32Array(pixels.buffer, pixels.byteOffset, N * N),
    out = new Uint32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const [u, v] =
        turns === 1
          ? [N - 1 - y, x]
          : turns === 2
            ? [N - 1 - x, N - 1 - y]
            : [y, N - 1 - x];
      out[v * N + u] = from[y * N + x];
    }
  return new Uint8ClampedArray(out.buffer);
}

// `main` is a binary mask. Returns the artwork for each position and the
// combined wall image the four installed sides should project.
export function arrange(main: Uint8ClampedArray, { order, art }: Sides) {
  const sides: Side[] = order.map((id, position) => ({
    id,
    pixels: rotate(art[id]?.pixels ?? main, position - id),
  }));
  const target = new Uint8ClampedArray(main.length);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x + 0.5 - N / 2,
        v = N / 2 - y - 0.5;
      const position =
        Math.abs(v) >= Math.abs(u) ? (v > 0 ? 0 : 2) : u > 0 ? 1 : 3;
      const i = 4 * (y * N + x);
      target.fill(sides[position].pixels[i], i, i + 3);
      target[i + 3] = 255;
    }
  return { sides, target };
}
