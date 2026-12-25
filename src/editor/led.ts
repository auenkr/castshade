// Kingbright APT1608QWF/D, DSAH2468 rev V.13B, pp. 1–3.
// https://www.kingbrightusa.com/images/catalog/SPEC/APT1608QWF-D.pdf
export const ledSpec = {
  part: "Kingbright APT1608QWF/D",
  width: 1.6,
  depth: 0.75,
  height: 0.8,
  base: 0.25,
  lensWidth: 1.1,
  halfAngle: 80,
  // The lens also glows from its sides, so at low angles the light seems to
  // come from behind its front face. tests/lightTrace.ts supports this value.
  lightCenter: 0.15,
  candela: 0.25,
  currentMA: 20,
  // Design choices for the separate carrier and power leads (mm).
  boardRadius: 5,
  boardDepth: 1,
  channelWidth: 1,
  channelDepth: 1.2,
} as const;
// Two enamelled wires run inside the box from the cover to the wall plate, down
// one of the two bottom corners. Seen from the LED they sit one behind the
// other, so they cast a single thin line. Distances are from the box center.
export const wire = {
  diameter: 0.2,
  radius: 78.4, // to the middle of the corner holes
  apart: 0.6,
  hole: 2, // along the diagonal; as wide as the channel in the cover
  exit: 2.2, // width of the groove across the back of the wall plate
} as const;
export type Corner = "left" | "right";
// From the light center to the back of the carrier board.
export const stackDepth =
  ledSpec.depth + ledSpec.boardDepth - ledSpec.lightCenter;

// Relative intensity sampled every 5° from the spatial distribution plot.
// Approximate rotational symmetry about the normal pointing toward the wall.
const intensity = [
  1, 0.998, 0.994, 0.986, 0.976, 0.962, 0.945, 0.924, 0.9, 0.872, 0.839, 0.803,
  0.76, 0.711, 0.654, 0.586, 0.5, 0.381, 0,
];
export function beam(degrees: number) {
  const position = Math.abs(degrees) / 5;
  if (position >= 18) return 0;
  const i = Math.floor(position);
  return intensity[i] + (position - i) * (intensity[i + 1] - intensity[i]);
}

// Unoccluded direct illuminance at the nominal test current, in lux.
export function wallLux(radius: number, height: number) {
  const distance = Math.hypot(height, radius);
  const angle = (Math.atan2(radius, height) * 180) / Math.PI;
  return (
    ledSpec.candela * beam(angle) * (height / distance) * (1000 / distance) ** 2
  );
}
