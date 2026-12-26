// The 1.6 x 0.8 x 0.75 mm package shared by the Kingbright APT1608 parts below.
// Sizes and angles are from their datasheets at
// https://www.kingbrightusa.com/images/catalog/SPEC/
export const ledSpec = {
  width: 1.6,
  depth: 0.75,
  height: 0.8,
  base: 0.25,
  lensWidth: 1.1,
  halfAngle: 80, // widest useful angle, from the white part
  // The lens also glows from its sides, so at low angles the light seems to
  // come from behind its front face. tests/lightTrace.ts supports this value.
  lightCenter: 0.15,
  candela: 0.25, // display reference, typical for the white part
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

// Relative intensity every 5° from the spatial distribution plots, with rotational
// symmetry about the normal pointing toward the wall.
const wide = [
  1, 0.998, 0.994, 0.986, 0.976, 0.962, 0.945, 0.924, 0.9, 0.872, 0.839, 0.803,
  0.76, 0.711, 0.654, 0.586, 0.5, 0.381, 0,
];
const medium = [
  1, 0.997, 0.987, 0.973, 0.951, 0.924, 0.892, 0.849, 0.807, 0.756, 0.701,
  0.645, 0.579, 0.5, 0.426, 0.346, 0.249, 0.146, 0,
];
// The 120° plots follow the cosine of the angle within 1%.
const narrow = Array.from({ length: 19 }, (_, i) =>
  i === 18 ? 0 : Math.cos((i * Math.PI) / 36),
);
export type Led = {
  name: string;
  color: string;
  beam: readonly number[];
  // A part whose datasheet was checked: package, brightness at 20 mA in mcd,
  // full beam angle and forward voltage (typical, maximum).
  part?: string;
  mcd?: number;
  angle?: number;
  volts?: readonly [number, number];
  clear?: boolean; // the chip shows in the lens, 0.25 mm off the middle
  sold?: string; // the name that shops use
};
// The colors without a part exist in this size from several shops, but
// no datasheet with the same package was found. They use the common 120° beam.
export const leds: readonly Led[] = [
  {
    name: "White",
    color: "#fffaf4",
    beam: wide,
    part: "Kingbright APT1608QWF/D",
    mcd: 250,
    angle: 160,
    volts: [3.3, 4],
  },
  { name: "Warm white", color: "#ffcf8a", beam: narrow },
  {
    name: "Amber",
    color: "#ff9a3c",
    beam: narrow,
    part: "Kingbright APT1608SYCK",
    mcd: 150,
    angle: 120,
    volts: [2, 2.5],
    clear: true,
  },
  {
    name: "Red",
    color: "#ff5a4d",
    beam: narrow,
    part: "Kingbright APT1608SURCK",
    mcd: 80,
    angle: 120,
    volts: [1.95, 2.5],
    clear: true,
  },
  { name: "Rose", color: "#ff7396", beam: narrow, sold: "pink" },
  { name: "Violet", color: "#be92ff", beam: narrow, sold: "purple" },
  {
    name: "Blue",
    color: "#6ca5ff",
    beam: medium,
    part: "Kingbright APT1608QBC/D",
    mcd: 100,
    angle: 130,
    volts: [3.3, 4],
    clear: true,
  },
  { name: "Aqua", color: "#61eece", beam: narrow, sold: "ice blue" },
  {
    name: "Green",
    color: "#00ff1e",
    beam: medium,
    part: "Kingbright APT1608ZGC",
    mcd: 600,
    angle: 130,
    volts: [3.3, 4.1],
    clear: true,
  },
];
export const [whiteLed] = leds;
// Hue and saturation as a point on a disc, so that near colors lie close together.
function chroma(color: string) {
  const [r, g, b] = color.match(/[0-9a-f]{2}/gi)!.map((v) => parseInt(v, 16));
  const top = Math.max(r, g, b, 1);
  return [(2 * r - g - b) / 2 / top, ((g - b) * Math.sqrt(0.75)) / top];
}
// The LED to buy for a color: the same one, or the closest for a custom color.
export function ledFor(color: string) {
  const [x, y] = chroma(color);
  const away = (led: Led) => {
    const [a, b] = chroma(led.color);
    return Math.hypot(a - x, b - y);
  };
  return leds.reduce((best, led) => (away(led) < away(best) ? led : best));
}
export function beam(degrees: number, curve: readonly number[] = wide) {
  const position = Math.abs(degrees) / 5;
  if (position >= 18) return 0;
  const i = Math.floor(position);
  return curve[i] + (position - i) * (curve[i + 1] - curve[i]);
}

// Unoccluded direct illuminance in lux. Every color is shown at the exposure that
// suits its brightness, as a camera would, so only the beam differs between them.
export function wallLux(
  radius: number,
  height: number,
  curve?: readonly number[],
) {
  const distance = Math.hypot(height, radius);
  const angle = (Math.atan2(radius, height) * 180) / Math.PI;
  return (
    ledSpec.candela *
    beam(angle, curve) *
    (height / distance) *
    (1000 / distance) ** 2
  );
}
