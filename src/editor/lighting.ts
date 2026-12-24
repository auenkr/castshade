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

// Fixed display exposure across LED distances. Feather the aperture rim.
export function lightLevel(t: number, height: number, diameter: number) {
  const lux = wallLux((t * diameter) / 2, height);
  const edge = Math.min(1, Math.max(0, (1 - t) / 0.32));
  return Math.sqrt(1 - Math.exp(-0.17 * lux)) * edge * edge * (3 - 2 * edge);
}
