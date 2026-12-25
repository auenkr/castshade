import {
  axes,
  cols as fineCols,
  fine,
  lid,
  plate,
  type Design,
} from "../src/editor/geometry.ts";

// Plane-stress finite elements on each panel lattice, coupled by a rigid front
// cover and a rigid wall plate. Both end bands are treated as clamped. The
// out-of-plane stiffness of the sides is ignored, which is conservative.
export const material = { E: 2000, nu: 0.35 }; // PLA, derated (MPa)
export type Section = { R: number; thickness: number; start: number };
type Vec = number[];

// The cuts are finer than this model needs. Merge each block of fine x fine cells
// and scale its stiffness by the share of it that is solid.
const cols = fineCols / fine;
function coarse(p: Design["panels"][number]) {
  const inner = p.cells.length / fineCols - 2;
  const cells = new Float64Array(cols * (inner / fine + 2)).fill(1);
  for (let y = 0; y < inner / fine; y++)
    for (let x = 0; x < cols; x++) {
      let solid = 0;
      for (let v = 0; v < fine; v++)
        for (let u = 0; u < fine; u++)
          solid += p.cells[(1 + y * fine + v) * fineCols + x * fine + u];
      cells[(y + 1) * cols + x] = solid / fine ** 2;
    }
  return { cells, stops: p.stops.filter((_, i) => i % fine === 0) };
}

function panelModel(
  side: Design["panels"][number],
  height: number,
  s: Section,
) {
  const p = coarse(side);
  const { E, nu } = material;
  const rows = p.cells.length / cols;
  const w = cols + 1,
    first = 1,
    last = rows - 1; // node rows held by the plate and the cover
  const free = last - first - 1;
  const n = free * w * 2,
    band = 2 * (w + 1) + 2;
  const at = (x: number, y: number) => [
    ((2 * x) / cols - 1) * s.R,
    s.start + ((p.stops[x] - s.start) * (y - 1)) / (rows - 2),
  ];
  const K = new Float64Array(n * band); // K[i*band + (i-j)], lower band
  const rhs = [0, 1, 2].map(() => new Float64Array(n));
  // Unit motions of the cover: along, axial, in-plane rotation about lid.
  const rigid = (x: number, y: number, m: number) => {
    const [px, py] = at(x, y);
    return m === 0 ? [1, 0] : m === 1 ? [0, 1] : [lid(height) - py, px];
  };
  const c = E / (1 - nu * nu),
    G = E / (2 * (1 + nu));
  const elements: { nodes: number[][]; ke: Float64Array; Bs: Vec[][] }[] = [];
  for (let y = first; y < last; y++)
    for (let x = 0; x < cols; x++) {
      const share = p.cells[y * cols + x];
      if (!share) continue;
      const nodes = [
        [x, y],
        [x + 1, y],
        [x + 1, y + 1],
        [x, y + 1],
      ];
      const xy = nodes.map(([i, j]) => at(i, j));
      const ke = new Float64Array(64);
      function strain(a: number, b: number) {
        const da = [-(1 - b), 1 - b, 1 + b, -(1 + b)].map((v) => v / 4);
        const db = [-(1 - a), -(1 + a), 1 + a, 1 - a].map((v) => v / 4);
        const sum = (d: Vec, k: number) =>
          d.reduce((t, v, i) => t + v * xy[i][k], 0);
        const [xa, ya, xb, yb] = [
          sum(da, 0),
          sum(da, 1),
          sum(db, 0),
          sum(db, 1),
        ];
        const det = xa * yb - ya * xb;
        const B = [
          new Array(8).fill(0),
          new Array(8).fill(0),
          new Array(8).fill(0),
        ];
        for (let i = 0; i < 4; i++) {
          const dx = (yb * da[i] - ya * db[i]) / det,
            dy = (xa * db[i] - xb * da[i]) / det;
          B[0][2 * i] = B[2][2 * i + 1] = dx;
          B[1][2 * i + 1] = B[2][2 * i] = dy;
        }
        return { B, det };
      }
      const g = 1 / Math.sqrt(3);
      // Stress is read at the corners, where bending in a thin brace peaks.
      const Bs = [-1, 1].flatMap((a) => [-1, 1].map((b) => strain(a, b).B));
      for (const a of [-g, g])
        for (const b of [-g, g]) {
          const { B, det } = strain(a, b);
          for (let i = 0; i < 8; i++)
            for (let j = 0; j < 8; j++)
              ke[8 * i + j] +=
                share *
                s.thickness *
                det *
                (c * (B[0][i] * B[0][j] + B[1][i] * B[1][j]) +
                  c * nu * (B[0][i] * B[1][j] + B[1][i] * B[0][j]) +
                  G * B[2][i] * B[2][j]);
        }
      elements.push({ nodes, ke, Bs });
      for (let i = 0; i < 8; i++) {
        const [xi, yi] = nodes[i >> 1];
        if (yi === first || yi === last) continue;
        const r = 2 * ((yi - first - 1) * w + xi) + (i & 1);
        for (let j = 0; j < 8; j++) {
          const [xj, yj] = nodes[j >> 1];
          if (yj === first) continue;
          if (yj === last) {
            for (let m = 0; m < 3; m++)
              rhs[m][r] -= ke[8 * i + j] * rigid(xj, yj, m)[j & 1];
            continue;
          }
          const q = 2 * ((yj - first - 1) * w + xj) + (j & 1);
          if (q <= r) K[r * band + r - q] += ke[8 * i + j];
        }
      }
    }
  for (let i = 0; i < n; i++) if (!K[i * band]) K[i * band] = 1;
  // Banded Cholesky, then three solves. Skip leading zeros in each row, which
  // stay zero, so that open cells cost nothing.
  const lead = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    let j = Math.max(0, i - band + 1);
    while (!K[i * band + i - j]) j++;
    lead[i] = j;
  }
  for (let i = 0; i < n; i++) {
    const lo = lead[i];
    for (let j = lo; j <= i; j++) {
      let v = K[i * band + i - j];
      const a = i * band + i,
        b = j * band + j;
      for (let k = Math.max(lo, lead[j]); k < j; k++) v -= K[a - k] * K[b - k];
      if (i === j) {
        if (!(v > 0)) throw Error("Panel is a mechanism");
        K[i * band] = Math.sqrt(v);
      } else K[i * band + i - j] = v / K[j * band];
    }
  }
  for (const f of rhs) {
    for (let i = 0; i < n; i++) {
      for (let k = lead[i]; k < i; k++) f[i] -= K[i * band + i - k] * f[k];
      f[i] /= K[i * band];
    }
    for (let i = n - 1; i >= 0; i--) {
      f[i] /= K[i * band];
      for (let k = lead[i]; k < i; k++) f[k] -= K[i * band + i - k] * f[i];
    }
  }
  const moved = (m: number, [x, y]: number[], k: number) =>
    y === first
      ? 0
      : y === last
        ? rigid(x, y, m)[k]
        : rhs[m][2 * ((y - first - 1) * w + x) + k];
  const local = elements.map((e) =>
    [0, 1, 2].map((m) =>
      Array.from({ length: 8 }, (_, i) => moved(m, e.nodes[i >> 1], i & 1)),
    ),
  );
  const S = [0, 1, 2].map(() => [0, 0, 0]);
  elements.forEach(({ ke }, e) => {
    for (let a = 0; a < 3; a++)
      for (let b = 0; b < 3; b++)
        for (let i = 0; i < 8; i++)
          for (let j = 0; j < 8; j++)
            S[a][b] += local[e][a][i] * ke[8 * i + j] * local[e][b][j];
  });
  function stress(q: Vec) {
    let peak = 0;
    elements.forEach(({ Bs }, e) => {
      for (const B of Bs) {
        const [ex, ey, xy] = B.map((r) =>
          r.reduce(
            (t, v, i) =>
              t + v * q.reduce((s, a, m) => s + a * local[e][m][i], 0),
            0,
          ),
        );
        const sx = c * (ex + nu * ey),
          sy = c * (ey + nu * ex),
          tau = G * xy;
        peak = Math.max(
          peak,
          Math.sqrt(sx * sx - sx * sy + sy * sy + 3 * tau * tau),
        );
      }
    });
    return peak;
  }
  return { S, stress };
}

function solve(A: number[][], b: Vec) {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < M.length; i++) {
    let p = i;
    for (let j = i; j < M.length; j++)
      if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]];
    for (let j = 0; j < M.length; j++) {
      if (j === i) continue;
      const f = M[j][i] / M[i][i];
      for (let k = i; k <= M.length; k++) M[j][k] -= f * M[i][k];
    }
  }
  return M.map((r, i) => r[M.length] / r[i]);
}

// Newtons and millimeters. Loads act at the outside face of the front cover.
export function analyze(d: Design, s: Section, force = 5) {
  const sides = d.panels.map((p) => panelModel(p, d.height, s));
  // Rows map cover motion (dx,dy,dz,rx,ry,rz) to one panel's u, v, theta.
  const maps = axes.map(([nx, ny]) => {
    const [tx, ty] = [ny, -nx];
    return [
      [tx, ty, 0, 0, 0, s.R * (nx * ty - ny * tx)],
      [0, 0, 1, s.R * ny, -s.R * nx, 0],
      [0, 0, 0, -nx, -ny, 0],
    ];
  });
  const K = Array.from({ length: 6 }, () => new Array(6).fill(0));
  sides.forEach(({ S }, p) => {
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 6; j++)
        for (let a = 0; a < 3; a++)
          for (let b = 0; b < 3; b++)
            K[i][j] += maps[p][a][i] * S[a][b] * maps[p][b][j];
  });
  const diagonal = force / Math.SQRT2;
  const loads: [string, Vec][] = [
    ["push sideways", [force, 0, 0, 0, force * plate, 0]],
    ["push down", [0, -force, 0, force * plate, 0, 0]],
    [
      "push diagonally",
      [diagonal, diagonal, 0, -diagonal * plate, diagonal * plate, 0],
    ],
    ["pull off wall", [0, 0, force, 0, 0, 0]],
    ["twist", [0, 0, 0, 0, 0, force * (s.R + s.thickness)]],
  ];
  return loads.map(([name, load]) => {
    const q = solve(K, load);
    const corner = s.R + s.thickness;
    const travel = Math.max(
      ...[-1, 1].flatMap((x) =>
        [-1, 1].map((y) =>
          Math.hypot(
            q[0] - q[5] * y * corner,
            q[1] + q[5] * x * corner,
            q[2] + q[3] * y * corner - q[4] * x * corner,
          ),
        ),
      ),
    );
    const stress = Math.max(
      ...sides.map((side, p) =>
        side.stress(maps[p].map((r) => r.reduce((t, v, i) => t + v * q[i], 0))),
      ),
    );
    return { name, travel, stress };
  });
}
