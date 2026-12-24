// Millimeters. The mounting wall is z=0. Side indices run clockwise from top.
export const R = 48,
  thickness = 1.2,
  outer = R + thickness,
  plate = 2.4,
  start = 6,
  cols = 160,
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
    diameter > 640 ||
    pixels.length !== N * N * 4
  )
    throw Error("Invalid projection dimensions.");
  // The final opening boundary follows the cone from the LED to the target circle.
  const stops = Array.from(
    { length: cols + 1 },
    (_, i) =>
      height * (1 - (2 * R * Math.hypot(1, (2 * i) / cols - 1)) / diameter),
  );
  const rows = Math.floor((stops[0] - start) / 0.52);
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
        const lum =
          0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
        if (pixels[i + 3] >= 128 && lum < threshold !== invert) dark++;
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

// Print outer face down. Local x runs clockwise, y goes from wall to cap,
// local z points inward. Scale the edge miters and aperture edges together.
export function panelMesh({ cells, stops }: Panel, height: number) {
  const points: number[] = [],
    faces: number[] = [],
    ids = new Map<number, number>();
  const rows = cells.length / cols;
  function vertex(x: number, y: number, z: number) {
    const key = (z * (rows + 1) + y) * (cols + 1) + x;
    if (!ids.has(key)) {
      const factor = z ? 1 : outer / R;
      const inner = start + ((stops[x] - start) * (y - 1)) / (rows - 2);
      const h =
        y === 0
          ? plate
          : y === rows
            ? lid(height)
            : height + (inner - height) * factor;
      ids.set(key, points.length / 3);
      points.push(((2 * x) / cols - 1) * R * factor, h - plate, z * thickness);
    }
    return ids.get(key)!;
  }
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    const x = i % cols,
      y = Math.floor(i / cols);
    const quad = (...corners: number[]) => {
      const [a, b, c, d] = corners.map((j) =>
        vertex(x + (j & 1), y + ((j >> 1) & 1), j >> 2),
      );
      faces.push(a, b, c, a, c, d);
    };
    quad(0, 2, 3, 1);
    quad(4, 5, 7, 6);
    if (!x || !cells[i - 1]) quad(0, 4, 6, 2);
    if (x === cols - 1 || !cells[i + 1]) quad(1, 3, 7, 5);
    if (!cells[i - cols]) quad(0, 1, 5, 4);
    if (!cells[i + cols]) quad(2, 6, 7, 3);
  }
  return { points, faces };
}
