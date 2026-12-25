import { front, outer } from "./geometry.ts";
import { exposure, lightLevel, wallRGB } from "./lighting.ts";
export const colors = [
  ["Warm white", "#ffcf8a"],
  ["White", "#fffaf4"],
  ["Aqua", "#61eece"],
  ["Blue", "#6ca5ff"],
  ["Violet", "#be92ff"],
  ["Rose", "#ff7396"],
];
// The color of a surface that shows the LED's light at this level, from 0 to 1.
function lit(led: string, level: number) {
  const rgb = led
    .slice(1)
    .match(/../g)!
    .map((c) => parseInt(c, 16));
  const white = 0.23 * level * level;
  const channels = rgb.map((v, j) =>
    Math.round(wallRGB[j] + level * (v + (255 - v) * white - wallRGB[j])),
  );
  return "rgb(" + channels.join(",") + ")";
}
export function stops(led: string, height: number, diameter: number) {
  return Array.from({ length: 49 }, (_, i) => {
    const at = i / 48;
    return { at, color: lit(led, lightLevel(at, height, diameter)) };
  });
}
export function gradient(led: string, height: number, diameter: number) {
  return (
    "radial-gradient(closest-side," +
    stops(led, height, diameter)
      .map((s) => s.color + " " + s.at * 100 + "%")
      .join(",") +
    ")"
  );
}
// How bright the front picture looks next to the wall, at the same exposure.
// Tracing light through the exported cover gives 5.8 lux behind the center of the
// picture and 3.5 lux at its corners (tests/frontLight.test.ts). 0.64 mm of
// white plastic is assumed to pass 40% of it. The wall is taken to reflect 80%.
const passes = 0.4 / 0.8;
export const frontLux = { center: 5.8, corner: 3.5 };
function frontColors(led: string) {
  return [frontLux.center, frontLux.corner].map((lux) =>
    lit(led, exposure(passes * lux)),
  );
}
export function glowGradient(led: string) {
  return `radial-gradient(farthest-corner, ${frontColors(led).join(", ")})`;
}
// The glowing parts of the picture in the color of the LED.
export function tint(
  picture: HTMLImageElement,
  led: string,
  size: number,
  unlit?: string,
) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(picture, 0, 0, size, size);
  ctx.globalCompositeOperation = "source-atop";
  const mid = size / 2;
  const fall = ctx.createRadialGradient(mid, mid, 0, mid, mid, mid * 1.4142);
  frontColors(led).forEach((color, i) => fall.addColorStop(i, color));
  ctx.fillStyle = fall;
  ctx.fillRect(0, 0, size, size);
  if (unlit) {
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = unlit;
    ctx.fillRect(0, 0, size, size);
  }
  return c;
}
export function exportPNG(
  mask: HTMLCanvasElement,
  diameter: number,
  led: string,
  height: number,
  picture?: HTMLImageElement,
) {
  const c = document.createElement("canvas");
  const size = mask.width,
    mid = size / 2,
    r = mid * 0.94;
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#191719";
  ctx.fillRect(0, 0, size, size);
  const lamp = ctx.createRadialGradient(mid, mid, 0, mid, mid, r);
  stops(led, height, diameter).forEach((s) => lamp.addColorStop(s.at, s.color));

  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(mask, mid - r, mid - r, 2 * r, 2 * r);
  const w = (2 * r * outer) / diameter;
  const cover = ctx.createLinearGradient(mid - w, mid - w, mid + w, mid + w);
  cover.addColorStop(0, picture ? "#312e31" : "#484343");
  cover.addColorStop(1, picture ? "#262326" : "#302d30");
  ctx.fillStyle = cover;
  ctx.beginPath();
  ctx.roundRect(mid - w, mid - w, w * 2, w * 2, w * 0.06);
  ctx.fill();
  ctx.strokeStyle = "#ffffff22";
  ctx.lineWidth = size / 1000;
  ctx.stroke();
  if (picture) {
    const half = (w * front.half) / outer;
    ctx.drawImage(
      tint(picture, led, Math.ceil(2 * half)),
      mid - half,
      mid - half,
      2 * half,
      2 * half,
    );
  }
  c.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "Castshade-4K.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
}
