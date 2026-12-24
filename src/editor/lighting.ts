import { R } from "./geometry.ts";

export const wallRGB = [25, 23, 25];
const emitterDiameter = 1;

// A circular emitter of diameter D has standard deviation D/4 along each
// axis. At a panel cut the projected spread scales with magnification - 1.
// Approximate oblique rays using the panel-normal distance and the LED
// height. A small floor also accounts for diffuse scatter at the wall.
export function spread(offset: number, height: number) {
  const scale = Math.max(0, offset / R - 1);
  const sigma = (emitterDiameter / 4) * scale;
  return Math.sqrt(
    0.65 ** 2 + sigma * sigma * (1 + 0.16 * (offset / height) ** 2),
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
  const radii = Uint16Array.from({ length: n }, (_, i) =>
    Math.max(
      1,
      Math.round(spread(Math.abs(i + 0.5 - n / 2) * mm, height) / mm),
    ),
  );
  const a = new Uint8Array(blocked.length),
    b = new Uint8Array(blocked.length);
  for (let i = 0; i < a.length; i++) a[i] = blocked[i] * 255;
  const prefix = new Uint32Array(n + 1);
  function pass(src: Uint8Array, dest: Uint8Array, vertical: boolean) {
    const stride = vertical ? n : 1;
    for (let line = 0; line < n; line++) {
      const base = vertical ? line : line * n;
      let total = 0;
      for (let p = 0, i = base; p < n; p++, i += stride) {
        total += src[i];
        prefix[p + 1] = total;
      }
      const minRadius = radii[line];
      for (let p = 0, i = base; p < n; p++, i += stride) {
        const r = Math.max(minRadius, radii[p]);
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

// Isotropic source on a plane: inverse-square distance times the cosine
// of incidence. Compress the dynamic range for display and feather the
// rim to account for beam falloff instead of drawing a hard boundary.
export function lightLevel(t: number, height: number, diameter: number) {
  const slope = (t * diameter) / (2 * height);
  const irradiance = 1 / Math.pow(1 + slope * slope, 1.5);
  const edge = Math.min(1, Math.max(0, (1 - t) / 0.32));
  return (
    Math.sqrt(1 - Math.exp(-5.2 * irradiance)) * edge * edge * (3 - 2 * edge)
  );
}
