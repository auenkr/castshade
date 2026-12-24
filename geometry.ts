export const N = 160;
// Flood from the frame, then span the shortest gap to each detached island.
export function stencil(
  pixels: Uint8ClampedArray,
  threshold: number,
  invert: boolean,
) {
  const a = new Uint8Array(N * N),
    frame = new Uint8Array(a.length);
  let dark = 0,
    open = 0,
    bridges = 0;
  for (let i = 0; i < a.length; i++) {
    const j = i * 4;
    const lum =
      pixels[j] * 0.299 + pixels[j + 1] * 0.587 + pixels[j + 2] * 0.114;
    if (Math.hypot((i % N) - 79.5, Math.floor(i / N) - 79.5) > 76)
      a[i] = frame[i] = 1;
    else if (pixels[j + 3] >= 128 && lum < threshold !== invert) {
      a[i] = 1;
      dark++;
    } else open++;
  }
  if (!dark || !open)
    throw Error("No contrast. Adjust the threshold or change image.");
  const steps = [1, -1, N, -N];
  for (;;) {
    // Fill point contacts that would create non-manifold edges.
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = N; i < a.length - 1; i++) {
        if (
          a[i] === a[i - N + 1] &&
          a[i - N] === a[i + 1] &&
          a[i] !== a[i + 1]
        ) {
          a[i] = a[i + 1] = 1;
          changed = true;
        }
      }
    }
    const seen = new Uint8Array(a.length),
      q = [0];
    seen[0] = 1;
    for (let h = 0; h < q.length; h++)
      for (const d of steps) {
        const k = q[h] + d;
        if (a[k] && !seen[k]) {
          seen[k] = 1;
          q.push(k);
        }
      }
    if (!a.some((v, i) => v && !seen[i])) break;
    if (++bridges > 100) throw Error("Too many islands. Simplify the image.");
    const parent = new Int32Array(a.length);
    search: for (let h = 0; h < q.length; h++)
      for (const d of steps) {
        let k = q[h] + d;
        if (k < 0 || k >= a.length || seen[k]) continue;
        if (a[k]) {
          const path: number[] = [];
          for (k = q[h]; !a[k]; k = parent[k]) path.push(k);
          for (const cell of path) {
            a[cell] = 1;
            a[cell + 1] = 1;
            a[cell + N] = 1;
          }
          break search;
        }
        seen[k] = 1;
        parent[k] = q[h];
        q.push(k);
      }
  }
  if (a.every(Boolean)) throw Error("No light openings remain.");
  return { a, frame, bridges };
}
// Emit only exposed quads. Shared lattice vertices keep every seam conforming.
export function mesh(mask: Uint8Array | null, depth: number) {
  const axis = mask
    ? Array.from({ length: N + 1 }, (_, i) => (i - 80) * 0.8)
    : [-64, -61.6, -2.8, 2.8, 61.6, 64];
  const levels = mask ? [0, 1.2] : [0, 2.4, depth + 2.4],
    n = axis.length - 1;
  const points: number[][] = [],
    ids = new Map<number, number>(),
    faces: number[] = [],
    edges = new Map();
  function filled(x: number, y: number, z: number) {
    if (x < 0 || y < 0 || x >= n || y >= n || z < 0 || z >= levels.length - 1)
      return false;
    return mask
      ? mask[(n - y - 1) * n + n - 1 - x]
      : z === 0
        ? x !== 2 || y !== 2
        : x === 0 || x === 4 || y === 0 || y === 4;
  }
  function vertex(x: number, y: number, z: number) {
    const key = (z * (n + 1) + y) * (n + 1) + x;
    if (!ids.has(key)) {
      const scale = mask ? 1 + levels[z] / depth : 1;
      ids.set(key, points.length);
      points.push(
        [axis[x] * scale, axis[y] * scale, levels[z]].map(Math.fround),
      );
    }
    return ids.get(key)!;
  }
  function triangle(i: number, j: number, k: number) {
    faces.push(i, j, k);
    for (const [a, b] of [
      [i, j],
      [j, k],
      [k, i],
    ]) {
      const key = a * 100000 + b;
      if (edges.has(key)) throw Error("Duplicate mesh edge");
      edges.set(key, true);
    }
  }
  for (let z = 0; z < levels.length - 1; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        if (!filled(x, y, z)) continue;
        const quad = (...corners: number[]) => {
          const [a, b, c, d] = corners.map((i) =>
            vertex(x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2)),
          );
          triangle(a, b, c);
          triangle(a, c, d);
        };
        if (!filled(x, y, z - 1)) quad(0, 2, 3, 1);
        if (!filled(x, y, z + 1)) quad(4, 5, 7, 6);
        if (!filled(x - 1, y, z)) quad(0, 4, 6, 2);
        if (!filled(x + 1, y, z)) quad(1, 3, 7, 5);
        if (!filled(x, y - 1, z)) quad(0, 1, 5, 4);
        if (!filled(x, y + 1, z)) quad(2, 6, 7, 3);
      }
  for (const key of edges.keys())
    if (!edges.has((key % 100000) * 100000 + Math.floor(key / 100000)))
      throw Error("Open mesh");
  return { points, faces };
}
