import { ledSpec, wallLux } from "./led.ts";
import { R } from "./geometry.ts";

export const wallRGB = [25, 23, 25];
// The lens face is a proxy for the luminous area, not a measured die map.
// Approximate the projected variance of a uniform rectangular source with
// horizontal long axis and finite lens depth, plus a wall scatter floor.
export function spread(offset: number, height: number, vertical = false) {
  const scale = Math.max(0, offset / R - 1);
  const width = vertical ? ledSpec.height : ledSpec.lensWidth;
  const depth = ledSpec.depth - ledSpec.base;
  return Math.sqrt(
    0.65 ** 2 +
      (scale ** 2 * (width ** 2 + ((depth * offset) / height) ** 2)) / 12,
  );
}

// Three variable-width box passes on each axis approximate a Gaussian.
// Calculate the spread in physical units so the crop view, 4K preview and
// exported image agree. The unfiltered binary mask stays intact for tests.
export function penumbra(
  blocked: Uint8Array,
  height: number,
  diameter: number,
) {
  const n = Math.sqrt(blocked.length);
  const mm = diameter / n;
  const radii = [false, true].map((vertical) =>
    Uint16Array.from({ length: n }, (_, i) =>
      Math.max(
        1,
        Math.round(
          spread(Math.abs(i + 0.5 - n / 2) * mm, height, vertical) / mm,
        ),
      ),
    ),
  );
  const a = new Uint8Array(blocked.length),
    b = new Uint8Array(blocked.length);
  for (let i = 0; i < a.length; i++) a[i] = blocked[i] * 255;
  const prefix = new Uint32Array(n + 1);
  function pass(src: Uint8Array, dest: Uint8Array, vertical: boolean) {
    const widths = radii[vertical ? 1 : 0];
    const stride = vertical ? n : 1;
    for (let line = 0; line < n; line++) {
      const base = vertical ? line : line * n;
      let total = 0;
      for (let p = 0, i = base; p < n; p++, i += stride) {
        total += src[i];
        prefix[p + 1] = total;
      }
      const minRadius = widths[line];
      for (let p = 0, i = base; p < n; p++, i += stride) {
        const r = Math.max(minRadius, widths[p]);
        const lo = Math.max(0, p - r),
          hi = Math.min(n, p + r + 1);
        // Unseen samples beyond the target are blocked by the panel rim.
        dest[i] =
          255 -
          Math.round(
            ((hi - lo) * 255 - (prefix[hi] - prefix[lo])) / (2 * r + 1),
          );
      }
    }
  }
  for (let k = 0; k < 3; k++) {
    pass(a, b, false);
    pass(b, a, true);
  }
  return a;
}

// Fixed display exposure across LED distances.
export const exposure = (lux: number) => Math.sqrt(1 - Math.exp(-0.17 * lux));
// Brightness of the unshaded wall. The simulated rim of the box already softens
// the circle, so only the last 3% fades out to meet the wall color.
export function lightLevel(
  t: number,
  height: number,
  diameter: number,
  curve?: readonly number[],
) {
  const edge = Math.min(1, Math.max(0, (1 - t) / 0.03));
  return (
    exposure(wallLux((t * diameter) / 2, height, curve)) *
    edge *
    edge *
    (3 - 2 * edge)
  );
}
// Turn the blocked share of the lamp into the opacity of the shadow. Light adds
// up on the wall before the eye or a camera sees it, so half of the light looks
// brighter than half of the display range.
export function shade(blocked: Uint8Array, height: number, diameter: number) {
  const n = Math.sqrt(blocked.length),
    steps = 512;
  const table = new Uint8Array((steps + 1) * 256);
  for (let i = 0; i <= steps; i++) {
    const lux = wallLux((i / steps) * diameter * Math.SQRT1_2, height);
    for (let v = 0; v < 256; v++)
      table[i * 256 + v] = Math.round(
        255 * (1 - exposure(lux * (1 - v / 255)) / exposure(lux)),
      );
  }
  const out = new Uint8Array(blocked.length);
  for (let i = 0; i < out.length; i++) {
    const v = blocked[i];
    if (v === 0 || v === 255) {
      out[i] = v;
      continue;
    }
    const x = (i % n) + 0.5 - n / 2,
      y = Math.floor(i / n) + 0.5 - n / 2;
    const r = Math.sqrt(x * x + y * y) / (n * Math.SQRT1_2);
    out[i] = table[Math.round(r * steps) * 256 + v];
  }
  return out;
}
