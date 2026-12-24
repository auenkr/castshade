import { design, isDark, lit, N, type Design, type Side } from "./geometry.ts";
import { excludedWidth } from "./simulator.ts";
import { ledSpec } from "./led.ts";
import { spread } from "./lighting.ts";

export const maxLedHeight = 90;

// Trace the connected panel grids before triangulation. Score the same wall
// region for every height so hiding a difficult detail cannot boost the score.
export function rankDesigns(
  pixels: Uint8ClampedArray,
  threshold: number,
  invert: boolean,
  diameter: number,
  sides?: Side[],
  fixed?: number, // keep other printed sides usable when one changes
) {
  const candidates: { box: Design; score: number }[] = [];
  const half = excludedWidth(maxLedHeight) / 2;
  const sharpest = spread(diameter / 2, maxLedHeight);
  let failure: unknown;
  for (let height = maxLedHeight; height >= 60; height -= 6) {
    if (fixed && height !== fixed) continue;
    // Keep the entire light circle inside the nominal half-intensity cone.
    if (diameter / 2 > height * Math.tan((ledSpec.halfAngle * Math.PI) / 180))
      continue;
    let box: Design;
    try {
      box = design(pixels, threshold, invert, height, diameter, sides);
    } catch (error) {
      failure ??= error;
      continue;
    }
    let union = 0,
      intersection = 0;
    for (let row = 1; row < N; row += 3) {
      const y = ((N / 2 - row - 0.5) * diameter) / N;
      for (let col = 1; col < N; col += 3) {
        const x = ((col + 0.5 - N / 2) * diameter) / N;
        if (
          x * x + y * y > (diameter * diameter) / 4 ||
          Math.max(Math.abs(x), Math.abs(y)) <= half
        )
          continue;
        const dark = isDark(pixels, 4 * (row * N + col), threshold, invert);
        const blocked = !lit(box, x, y);
        if (dark || blocked) union++;
        if (dark && blocked) intersection++;
      }
    }
    // Give edge sharpness up to one percentage point of the score.
    const score =
      intersection / Math.max(1, union) +
      (0.01 * sharpest) / spread(diameter / 2, height);
    candidates.push({ box, score });
  }
  if (!candidates.length) throw failure ?? Error("No LED position fits.");
  return candidates.sort((a, b) => b.score - a.score);
}
