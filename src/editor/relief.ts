import { front } from "./geometry.ts";

// White plastic is assumed to pass 40% of the light at 0.64 mm and to lose the
// same share with every further 0.64 mm. Real filaments differ.
const loss = -Math.log(0.4) / 0.64;
export const passes = (thickness: number) => Math.exp(-loss * thickness);
// The thickness for a tone from 0 to 1, relative to the brightest spot.
export function thickness(tone: number) {
  const t = front.thin - Math.log(Math.max(tone, 1e-6)) / loss;
  return Math.min(front.thick, Math.max(front.thin, t));
}
// Rows of thickness in mm from the top left, as seen from the room.
export function readRelief(text: string) {
  const side = front.cells + 1;
  const out = Float32Array.from(
    atob(text),
    (c) => c.charCodeAt(0) * front.unit,
  );
  if (out.length !== side * side) throw Error("Wrong size of front picture");
  // The pin of the post needs full thickness above it.
  const cell = (2 * front.half) / front.cells;
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++)
      if (Math.hypot(x * cell - front.half, y * cell - front.half) < 4.2)
        out[y * side + x] = front.thick;
  return out;
}
// The panel with its flat back at z = 0 and the picture on top, as it prints.
// It also hangs that way round, so x points right as seen from the room.
export function panelSolid(relief: Float32Array) {
  const { cells, half, margin, size, edge, pin } = front;
  const line = [
    -size,
    -half - margin,
    ...Array.from(
      { length: cells + 1 },
      (_, i) => (2 * half * i) / cells - half,
    ),
    half + margin,
    size,
  ];
  const n = line.length;
  const position: number[] = [],
    index: number[] = [];
  line.forEach((y, j) =>
    line.forEach((x, i) => {
      const inside = i > 1 && j > 1 && i < n - 2 && j < n - 2;
      position.push(
        x,
        y,
        inside ? relief[(cells + 2 - j) * (cells + 1) + i - 2] : edge,
      );
    }),
  );
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i,
        b = a + 1,
        c = b + n,
        d = a + n;
      // Split along the flatter diagonal, so edges in the picture stay clean.
      const z = (v: number) => position[3 * v + 2];
      if (Math.abs(z(a) - z(c)) <= Math.abs(z(b) - z(d)))
        index.push(a, b, c, a, c, d);
      else index.push(a, b, d, b, c, d);
    }
  // Around the border, counterclockwise from above.
  const top = [
    ...line.map((_, i) => i).slice(0, -1),
    ...line.map((_, j) => j * n + n - 1).slice(0, -1),
    ...line.map((_, i) => n * n - 1 - i).slice(0, -1),
    ...line.map((_, j) => (n - 1 - j) * n).slice(0, -1),
  ];
  const under = n * n,
    m = top.length;
  for (const v of top) position.push(position[3 * v], position[3 * v + 1], 0);
  const hole = under + m,
    r = pin.half + pin.fit;
  for (const z of [0, pin.length + pin.room])
    for (const [x, y] of [
      [-r, -r],
      [r, -r],
      [r, r],
      [-r, r],
    ])
      position.push(x, y, z);
  top.forEach((v, i) => {
    const next = (i + 1) % m,
      corner = hole + Math.floor(i / (n - 1));
    index.push(v, under + i, under + next, v, under + next, top[next]);
    index.push(corner, under + next, under + i);
  });
  for (let k = 0; k < 4; k++) {
    const next = (k + 1) % 4,
      at = under + ((k + 1) % 4) * (n - 1);
    index.push(hole + k, hole + next, at);
    index.push(hole + k, hole + k + 4, hole + next + 4);
    index.push(hole + k, hole + next + 4, hole + next);
  }
  index.push(hole + 4, hole + 6, hole + 5, hole + 4, hole + 7, hole + 6);
  return { position, index };
}
